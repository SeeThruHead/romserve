import type { AbsolutePath, RelativePath } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import type { LinkOutcome, ProjectionEntry } from "./ProjectionFs.ts"
import { ProjectionFs } from "./ProjectionFs.ts"

export type MemoryFsState = Map<string, Map<string, ProjectionEntry>>

export const emptyState = (): MemoryFsState => new Map()

const folderOf = (state: MemoryFsState, root: string): Map<string, ProjectionEntry> => {
  const existing = state.get(root)
  if (existing !== undefined) return existing
  const created = new Map<string, ProjectionEntry>()
  state.set(root, created)
  return created
}

export const putForeign = (
  state: MemoryFsState,
  root: AbsolutePath,
  name: RelativePath
): void => {
  folderOf(state, root).set(name, { _tag: "Foreign", name })
}

export const layer = (state: MemoryFsState): Layer.Layer<ProjectionFs> =>
  Layer.succeed(ProjectionFs)({
    read: (root) => Effect.sync(() => Array.from(folderOf(state, root).values())),

    ensureDirectory: (root) => Effect.sync(() => void folderOf(state, root)),

    write: (root, name) =>
      Effect.sync(() => {
        folderOf(state, root).set(name, { _tag: "Foreign", name })
      }),

    link: (root, requests) =>
      Effect.sync(() => {
        const folder = folderOf(state, root)
        return requests.map((request): LinkOutcome => {
          folder.set(request.name, {
            _tag: "Link",
            name: request.name,
            target: request.target
          })
          return { _tag: "Created", name: request.name }
        })
      }),

    remove: (root, names) =>
      Effect.sync(() => {
        const folder = folderOf(state, root)
        return names.filter((name) => folder.delete(name)).length
      })
  })
