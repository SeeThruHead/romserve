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

const readExisting = (root: string): Existing => {
  const links = new Map<string, string>()
  const foreign = new Set<string>()

  const walk = (dir: string, prefix: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`
      const full = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        links.set(rel, path.basename(fs.readlinkSync(full)))
      } else if (entry.isDirectory()) {
        walk(full, rel)
      } else {
        foreign.add(rel)
      }
    }
  }

  if (fs.existsSync(root)) walk(root, "")
  return { links, foreign }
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

const prune = (root: string, existing: Existing, wanted: ReadonlySet<string>): number => {
  let removed = 0
  for (const name of existing.links.keys()) {
    if (wanted.has(name)) continue
    fs.rmSync(path.join(root, name), { force: true })
    removed += 1
  }
  return removed
}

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

  let created = 0
  let unchanged = 0

  for (const batch of chunk(unique, CHUNK_SIZE)) {
    for (const spec of batch) {
      const outcome = linkOne(root, config.storeRoot, spec, existing, failed)
      if (outcome === "created") created += 1
      else if (outcome === "unchanged") unchanged += 1
    }
  }

  const removed = shouldPrune ? prune(root, existing, new Set(unique.map((s) => s.name))) : 0

  return { created, unchanged, removed, failed }
}

const attempt = (
  config: SymlinkProjectionConfig,
  root: string,
  specs: ReadonlyArray<LinkSpec>,
  shouldPrune: boolean
): Effect.Effect<ProjectionReport, ProjectionFailure> =>
  Effect.try({
    try: () => write(config, root, specs, shouldPrune),
    catch: (cause) =>
      cause instanceof ProjectionFailure ? cause : new ProjectionFailure({
        path: root,
        reason: (cause as NodeJS.ErrnoException).code === "ENOSPC" ? "disk-full" : "unwritable",
        detail: cause instanceof Error ? cause.message : String(cause)
      })
  })

export const layer = (config: SymlinkProjectionConfig): Layer.Layer<ProjectionWriter> =>
  Layer.succeed(ProjectionWriter)({
    project: (root, specs) => attempt(config, root, specs, false),
    reconcile: (root, desired) => attempt(config, root, desired, true)
  })
