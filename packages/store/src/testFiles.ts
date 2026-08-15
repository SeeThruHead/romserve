import { Effect, Layer, Stream } from "effect"
import { FileError, Files } from "./Files.ts"
import { ByteSize } from "./values.ts"
import type { AbsolutePath } from "./values.ts"

/**
 * A filesystem in a Map, for the store's own tests.
 *
 * Not exported from the package: a test double is not part of a public API, and
 * a domain that ships one has told its callers something about its internals.
 */
export type Contents = Map<string, Uint8Array>

export const filesFrom = (contents: Contents): Layer.Layer<Files> => {
  const missing = (path: AbsolutePath) =>
    new FileError({ path, reason: "not-found", detail: `${path} is not here` })

  const get = (path: AbsolutePath) =>
    Effect.suspend(() => {
      const found = contents.get(path)
      return found === undefined ? Effect.fail(missing(path)) : Effect.succeed(found)
    })

  return Layer.succeed(Files)({
    read: (path) => Stream.fromEffect(get(path)),
    readAll: get,
    write: (path, bytes) => Effect.sync(() => void contents.set(path, bytes)),
    writeAtomic: (path, from) =>
      get(from).pipe(
        Effect.map((bytes) => {
          contents.set(path, bytes)
          contents.delete(from)
        })
      ),
    copy: (from, to) => get(from).pipe(Effect.map((bytes) => void contents.set(to, bytes))),
    exists: (path) => Effect.sync(() => contents.has(path)),
    ensureDirectory: () => Effect.void,
    remove: (path) => Effect.sync(() => void contents.delete(path)),
    sizeOf: (path) => get(path).pipe(Effect.map((bytes) => ByteSize.make(bytes.length))),
    scratchDirectory: Effect.succeed("/scratch" as AbsolutePath)
  })
}
