import { Effect, Layer } from "effect"
import { chunk, CHUNK_SIZE, partitionCollisions, ProjectionWriter } from "./ProjectionWriter.ts"
import type { LinkSpec, ProjectionReport } from "./schema/projection.ts"

export type MemoryProjectionState = Map<string, Map<string, string>>

const folderOf = (state: MemoryProjectionState, path: string): Map<string, string> => {
  const existing = state.get(path)
  if (existing !== undefined) return existing
  const created = new Map<string, string>()
  state.set(path, created)
  return created
}

const write = (
  state: MemoryProjectionState,
  path: string,
  specs: ReadonlyArray<LinkSpec>,
  prune: boolean
): ProjectionReport => {
  const { failed, unique } = partitionCollisions(specs)
  const folder = folderOf(state, path)

  let created = 0
  let unchanged = 0

  for (const batch of chunk(unique, CHUNK_SIZE)) {
    for (const spec of batch) {
      if (folder.get(spec.name) === spec.sha1) unchanged += 1
      else {
        folder.set(spec.name, spec.sha1)
        created += 1
      }
    }
  }

  let removed = 0
  if (prune) {
    const wanted = new Set(unique.map((s) => s.name))
    for (const name of Array.from(folder.keys())) {
      if (wanted.has(name)) continue
      folder.delete(name)
      removed += 1
    }
  }

  return { created, unchanged, removed, failed }
}

export const layer = (state: MemoryProjectionState): Layer.Layer<ProjectionWriter> =>
  Layer.succeed(ProjectionWriter)({
    project: (path, specs) => Effect.sync(() => write(state, path, specs, false)),
    reconcile: (path, desired) => Effect.sync(() => write(state, path, desired, true))
  })

export const emptyState = (): MemoryProjectionState => new Map()
