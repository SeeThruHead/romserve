import { Context, Effect, Layer } from "effect"
import type { LibraryEntry } from "./schema/library-entry.ts"

export class Library extends Context.Service<Library, {
  readonly entries: () => Effect.Effect<ReadonlyArray<LibraryEntry>>
}>()("collections/Library") {
  static fixed = (entries: ReadonlyArray<LibraryEntry>): Layer.Layer<Library> =>
    Layer.succeed(Library)({ entries: () => Effect.succeed(entries) })
}
