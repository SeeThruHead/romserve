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
  readonly storeRoot: string
}

const blobPath = (storeRoot: string, sha1: string): string =>
  path.join(storeRoot, sha1.slice(0, 2), sha1)

type Existing = {
  readonly links: Map<string, string>
  readonly foreign: Set<string>
}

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

const readExisting = (root: string): Existing => {
  const entries = fs.existsSync(root) ? walk(root, "") : []
  return {
    links: new Map(
      entries.filter((e) => e.kind === "link").map((e) => [e.name, e.sha1] as const)
    ),
    foreign: new Set(entries.filter((e) => e.kind === "foreign").map((e) => e.name))
  }
}

const ensureDirectory = (root: string): void => {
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
  root: string,
  storeRoot: string,
  spec: LinkSpec,
  existing: Existing,
  failed: Array<FailedSpec>
): "created" | "unchanged" | "failed" => {
  if (existing.foreign.has(spec.name)) {
    failed.push({
      spec,
      reason: "occupied-by-real-file",
      detail: "a regular file already occupies this name; refusing to overwrite"
    })
    return "failed"
  }

  if (existing.links.get(spec.name) === spec.sha1) return "unchanged"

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

const prune = (root: string, existing: Existing, wanted: ReadonlySet<string>): number =>
  Array.from(existing.links.keys())
    .filter((name) => !wanted.has(name))
    .map((name) => fs.rmSync(path.join(root, name), { force: true }))
    .length

const reportSpan = (
  root: string,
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
  root: string,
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
    : 0

  return {
    created: outcomes.filter((outcome) => outcome === "created").length,
    unchanged: outcomes.filter((outcome) => outcome === "unchanged").length,
    removed,
    failed
  }
}

const attempt = (
  config: SymlinkProjectionConfig,
  root: string,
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
