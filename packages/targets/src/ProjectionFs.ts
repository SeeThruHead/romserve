import type { AbsolutePath, RelativePath } from "@romserve/kernel"
import { Context } from "effect"
import type { Effect } from "effect"
import type { ProjectionFailure } from "./ProjectionWriter.ts"

export type ProjectionEntry =
  | { readonly _tag: "Link"; readonly name: RelativePath; readonly target: AbsolutePath }
  | { readonly _tag: "Foreign"; readonly name: RelativePath }

export type LinkRequest = {
  readonly name: RelativePath
  readonly target: AbsolutePath
}

export type LinkOutcome =
  | { readonly _tag: "Created"; readonly name: RelativePath }
  | { readonly _tag: "Failed"; readonly name: RelativePath; readonly detail: string }

/**
 * Filesystem access scoped to what a projection needs.
 *
 * Every operation takes a batch. A projection can run to 200k entries, and an
 * Effect per entry would cost more than the syscall it wraps — so the batching
 * lives in the interface rather than being fought for underneath it.
 *
 * `effect/FileSystem` is not used: it has no `lstat` and its `stat` follows
 * symlinks, so it cannot answer "is this entry a link, and to what?" — which is
 * the whole of `reconcile`'s read.
 */
export class ProjectionFs extends Context.Service<ProjectionFs, {
  readonly read: (
    root: AbsolutePath
  ) => Effect.Effect<ReadonlyArray<ProjectionEntry>, ProjectionFailure>
  readonly ensureDirectory: (root: AbsolutePath) => Effect.Effect<void, ProjectionFailure>
  readonly write: (
    root: AbsolutePath,
    name: RelativePath,
    contents: string
  ) => Effect.Effect<void, ProjectionFailure>
  readonly link: (
    root: AbsolutePath,
    requests: ReadonlyArray<LinkRequest>
  ) => Effect.Effect<ReadonlyArray<LinkOutcome>, ProjectionFailure>
  readonly remove: (
    root: AbsolutePath,
    names: ReadonlyArray<RelativePath>
  ) => Effect.Effect<number, ProjectionFailure>
}>()("targets/ProjectionFs") {}
