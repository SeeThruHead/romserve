import { Context, Data } from "effect"
import type { Effect, Stream } from "effect"
import type { AbsolutePath, ByteSize } from "./values.ts"

export class FileError extends Data.TaggedError("FileError")<{
  readonly path: AbsolutePath
  readonly reason: "not-found" | "unreadable" | "unwritable" | "disk-full"
  readonly detail: string
}> {}

/**
 * Somewhere to keep bytes.
 *
 * The store knows it needs to read a file, write one, and move one into place
 * atomically. It does not know whether that is a local disk, a bucket or a
 * network share — that is the shell's decision, and keeping it there is what
 * lets the store run anywhere.
 *
 * `read` returns a stream because a rom can be gigabytes and hashing does not
 * need it all at once; `readAll` exists because a zip's central directory is
 * read by seeking around a buffer and streaming buys nothing.
 */
export class Files extends Context.Service<Files, {
  readonly read: (path: AbsolutePath) => Stream.Stream<Uint8Array, FileError>
  readonly readAll: (path: AbsolutePath) => Effect.Effect<Uint8Array, FileError>
  readonly write: (
    path: AbsolutePath,
    bytes: Uint8Array
  ) => Effect.Effect<void, FileError>
  /** Write elsewhere then move into place, so a reader never sees a partial blob. */
  readonly writeAtomic: (
    path: AbsolutePath,
    from: AbsolutePath
  ) => Effect.Effect<void, FileError>
  readonly copy: (from: AbsolutePath, to: AbsolutePath) => Effect.Effect<void, FileError>
  readonly exists: (path: AbsolutePath) => Effect.Effect<boolean, FileError>
  readonly ensureDirectory: (path: AbsolutePath) => Effect.Effect<void, FileError>
  readonly remove: (path: AbsolutePath) => Effect.Effect<void, FileError>
  readonly sizeOf: (path: AbsolutePath) => Effect.Effect<ByteSize, FileError>
  /** A directory the shell is willing to have filled and emptied. */
  readonly scratchDirectory: Effect.Effect<AbsolutePath, FileError>
}>()("store/Files") {}
