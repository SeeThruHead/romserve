import { Count } from "@romserve/kernel"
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

const writeBatch = (
  folder: Map<string, string>,
  batch: ReadonlyArray<LinkSpec>
): { created: number; unchanged: number } =>
  batch.reduce(
    (counts, spec) => {
      if (folder.get(spec.name) === spec.sha1) {
        return { created: counts.created, unchanged: counts.unchanged + 1 }
      }
      folder.set(spec.name, spec.sha1)
      return { created: counts.created + 1, unchanged: counts.unchanged }
    },
    { created: 0, unchanged: 0 }
  )

const pruneFolder = (folder: Map<string, string>, wanted: ReadonlySet<string>): number =>
  Array.from(folder.keys())
    .filter((name) => !wanted.has(name))
    .filter((name) => folder.delete(name))
    .length

const write = (
  state: MemoryProjectionState,
  path: string,
  specs: ReadonlyArray<LinkSpec>,
  prune: boolean
): ProjectionReport => {
  const { failed, unique } = partitionCollisions(specs)
  const folder = folderOf(state, path)

  const written = chunk(unique, CHUNK_SIZE)
    .map((batch) => writeBatch(folder, batch))
    .reduce(
      (total, batch) => ({
        created: total.created + batch.created,
        unchanged: total.unchanged + batch.unchanged
      }),
      { created: 0, unchanged: 0 }
    )

  const removed = prune
    ? Count.make(pruneFolder(folder, new Set(unique.map((spec) => spec.name))))
    : Count.make(0)

  return {
    created: Count.make(written.created),
    unchanged: Count.make(written.unchanged),
    removed,
    failed
  }
}

export const layer = (state: MemoryProjectionState): Layer.Layer<ProjectionWriter> =>
  Layer.succeed(ProjectionWriter)({
    project: (path, specs) =>
      Effect.sync(() => write(state, path, specs, false)).pipe(
        Effect.withSpan("targets/MemoryProjection.project")
      ),
    reconcile: (path, desired) =>
      Effect.sync(() => write(state, path, desired, true)).pipe(
        Effect.withSpan("targets/MemoryProjection.reconcile")
      )
  })

export const emptyState = (): MemoryProjectionState => new Map()
