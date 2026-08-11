import { AbsolutePath, Count } from "@romserve/kernel"
import type { Sha1 } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as path from "node:path"
import {
  chunk,
  CHUNK_SIZE,
  partitionCollisions,
  ProjectionFailure,
  ProjectionWriter
} from "./ProjectionWriter.ts"
import type { FailedSpec, LinkSpec, ProjectionReport } from "./schema/projection.ts"

export type SymlinkProjectionConfig = {
  readonly storeRoot: AbsolutePath
}

const blobPath = (storeRoot: AbsolutePath, sha1: Sha1): AbsolutePath =>
  AbsolutePath.make(path.join(storeRoot, sha1.slice(0, 2), sha1))

type ExistingEntry =
  | { readonly _tag: "Link"; readonly sha1: string }
  | { readonly _tag: "Foreign" }

type Existing = ReadonlyMap<string, ExistingEntry>

type Entry =
  | { readonly kind: "link"; readonly name: string; readonly sha1: string }
  | { readonly kind: "foreign"; readonly name: string }

const walk = (dir: string, prefix: string): ReadonlyArray<Entry> =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry): ReadonlyArray<Entry> => {
    const name = prefix === "" ? entry.name : `${prefix}/${entry.name}`
    const full = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      return [{ kind: "link", name, sha1: path.basename(fs.readlinkSync(full)) }]
    }
    return entry.isDirectory() ? walk(full, name) : [{ kind: "foreign", name }]
  })

const readExisting = (root: AbsolutePath): Existing =>
  new Map(
    (fs.existsSync(root) ? walk(root, "") : []).map((entry) =>
      [
        entry.name,
        entry.kind === "link"
          ? { _tag: "Link" as const, sha1: entry.sha1 }
          : { _tag: "Foreign" as const }
      ] as const
    )
  )

const ensureDirectory = (root: AbsolutePath): void => {
  const stat = fs.existsSync(root) ? fs.statSync(root) : undefined
  if (stat !== undefined && !stat.isDirectory()) {
    throw new ProjectionFailure({
      path: root,
      reason: "not-a-directory",
      detail: "projection path exists and is not a directory"
    })
  }
  fs.mkdirSync(root, { recursive: true })
}

const linkOne = (
  root: AbsolutePath,
  storeRoot: AbsolutePath,
  spec: LinkSpec,
  existing: Existing,
  failed: Array<FailedSpec>
): "created" | "unchanged" | "failed" => {
  const current = existing.get(spec.name)
  if (current?._tag === "Foreign") {
    failed.push({
      spec,
      reason: "occupied-by-real-file",
      detail: "a regular file already occupies this name; refusing to overwrite"
    })
    return "failed"
  }

  if (current?._tag === "Link" && current.sha1 === spec.sha1) return "unchanged"

  const full = path.join(root, spec.name)
  try {
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.rmSync(full, { force: true })
    fs.symlinkSync(blobPath(storeRoot, spec.sha1), full)
    return "created"
  } catch (cause) {
    failed.push({
      spec,
      reason: "write-failed",
      detail: cause instanceof Error ? cause.message : String(cause)
    })
    return "failed"
  }
}

const prune = (root: AbsolutePath, existing: Existing, wanted: ReadonlySet<string>): Count =>
  Count.make(
    Array.from(existing)
      .filter(([name, entry]) => entry._tag === "Link" && !wanted.has(name))
      .map(([name]) => fs.rmSync(path.join(root, name), { force: true }))
      .length
  )

const reportSpan = (
  root: AbsolutePath,
  specs: ReadonlyArray<LinkSpec>,
  effect: Effect.Effect<ProjectionReport, ProjectionFailure>
): Effect.Effect<ProjectionReport, ProjectionFailure> =>
  effect.pipe(
    Effect.tap((report) =>
      Effect.annotateCurrentSpan({
        "projection.path": root,
        "projection.requested": specs.length,
        "projection.chunks": Math.ceil(specs.length / CHUNK_SIZE),
        "projection.created": report.created,
        "projection.unchanged": report.unchanged,
        "projection.removed": report.removed,
        "projection.failed": report.failed.length
      })
    )
  )

const write = (
  config: SymlinkProjectionConfig,
  root: AbsolutePath,
  specs: ReadonlyArray<LinkSpec>,
  shouldPrune: boolean
): ProjectionReport => {
  ensureDirectory(root)

  const { failed: collisions, unique } = partitionCollisions(specs)
  const failed = [...collisions]
  const existing = readExisting(root)

  const outcomes = chunk(unique, CHUNK_SIZE).flatMap((batch) =>
    batch.map((spec) => linkOne(root, config.storeRoot, spec, existing, failed))
  )

  const removed = shouldPrune
    ? prune(root, existing, new Set(unique.map((spec) => spec.name)))
    : Count.make(0)

  return {
    created: Count.make(outcomes.filter((outcome) => outcome === "created").length),
    unchanged: Count.make(outcomes.filter((outcome) => outcome === "unchanged").length),
    removed,
    failed
  }
}

const attempt = (
  config: SymlinkProjectionConfig,
  root: AbsolutePath,
  specs: ReadonlyArray<LinkSpec>,
  shouldPrune: boolean
): Effect.Effect<ProjectionReport, ProjectionFailure> =>
  reportSpan(
    root,
    specs,
    Effect.try({
      try: () => write(config, root, specs, shouldPrune),
      catch: (cause) =>
        cause instanceof ProjectionFailure ? cause : new ProjectionFailure({
          path: root,
          reason: (cause as NodeJS.ErrnoException).code === "ENOSPC" ? "disk-full" : "unwritable",
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })
  )

export const layer = (config: SymlinkProjectionConfig): Layer.Layer<ProjectionWriter> =>
  Layer.succeed(ProjectionWriter)({
    project: (root, specs) =>
      attempt(config, root, specs, false).pipe(
        Effect.withSpan("targets/SymlinkProjection.project")
      ),
    reconcile: (root, desired) =>
      attempt(config, root, desired, true).pipe(
        Effect.withSpan("targets/SymlinkProjection.reconcile")
      )
  })
