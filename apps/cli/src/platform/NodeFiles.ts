import { ByteSize, FileError, Files } from "@romserve/store"
import type { AbsolutePath } from "@romserve/store"
import { Effect, Layer, Stream } from "effect"
import { createReadStream } from "node:fs"
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

/**
 * The shell's answer to the store's Files port: a local disk.
 */
const failure = (path: AbsolutePath, cause: unknown): FileError => {
  const code = (cause as NodeJS.ErrnoException).code
  return new FileError({
    path,
    reason: code === "ENOENT"
      ? "not-found"
      : code === "ENOSPC"
      ? "disk-full"
      : code === "EACCES"
      ? "unwritable"
      : "unreadable",
    detail: cause instanceof Error ? cause.message : String(cause)
  })
}

const attempt = <A>(path: AbsolutePath, run: () => Promise<A>): Effect.Effect<A, FileError> =>
  Effect.tryPromise({ try: run, catch: (cause) => failure(path, cause) })

export const layer: Layer.Layer<Files> = Layer.succeed(Files)({
  // Streamed rather than read whole: a rom can be gigabytes and the only reader
  // is a hasher, which never needs more than a chunk at a time.
  read: (path) =>
    Stream.fromAsyncIterable(
      createReadStream(path),
      (cause) => failure(path, cause)
    ).pipe(Stream.map((chunk) => chunk as Uint8Array)),

  readAll: (path) => attempt(path, async () => new Uint8Array(await readFile(path))),

  write: (path, bytes) =>
    attempt(path, async () => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, bytes)
    }),

  // Written elsewhere, then moved: a reader never sees a half-written blob.
  writeAtomic: (path, from) =>
    attempt(path, async () => {
      await mkdir(dirname(path), { recursive: true })
      await rename(from, path)
    }),

  copy: (from, to) =>
    attempt(to, async () => {
      await mkdir(dirname(to), { recursive: true })
      await copyFile(from, to)
    }),

  exists: (path) => attempt(path, () => stat(path).then(() => true, () => false)),

  ensureDirectory: (path) => attempt(path, () => mkdir(path, { recursive: true }).then(() => {})),

  remove: (path) => attempt(path, () => rm(path, { recursive: true, force: true })),

  sizeOf: (path) => attempt(path, async () => ByteSize.make((await stat(path)).size)),

  scratchDirectory: Effect.tryPromise({
    try: async () => (await mkdtemp(join(tmpdir(), "romserve-"))) as AbsolutePath,
    catch: (cause) =>
      new FileError({
        path: tmpdir() as AbsolutePath,
        reason: "unwritable",
        detail: cause instanceof Error ? cause.message : String(cause)
      })
  })
})
