import { Context, Effect, Layer, Schema, Stream } from "effect"
import { createHash } from "node:crypto"
import { Files } from "../Files.ts"
import type { FileError } from "../Files.ts"
import { ByteSize, Crc32, Md5, Sha1 } from "../values.ts"
import type { AbsolutePath } from "../values.ts"

export class HasherError extends Schema.TaggedError<HasherError>()("HasherError", {
  path: Schema.String,
  cause: Schema.Unknown
}) {}

/**
 * node:crypto and the CRC table below are pure functions of bytes, not IO. They
 * compute; they do not reach anything. Where the bytes come from is the Files
 * capability's business.
 */

export type FileHashes = {
  readonly sha1: Sha1
  readonly crc32: Crc32
  readonly md5: Md5
  /** Counted while hashing: the stream already sees every byte. */
  readonly sizeBytes: ByteSize
}

export class Hasher extends Context.Service<Hasher, {
  readonly hashFile: (path: AbsolutePath) => Effect.Effect<FileHashes, HasherError>
}>()("Hasher") {}

// ---------------------------------------------------------------------------
// CRC32 — IEEE 802.3 polynomial 0xEDB88320, standard table-driven implementation
// ---------------------------------------------------------------------------

const crc32Entry = (byte: number): number =>
  Array.from({ length: 8 }).reduce<number>(
    (c) => (c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1),
    byte
  ) >>> 0

const crc32Table: Uint32Array = Uint32Array.from(
  Array.from({ length: 256 }, (_, byte) => crc32Entry(byte))
)

const crc32Update = (crc: number, chunk: Uint8Array): number =>
  (chunk.reduce(
    (c, byte) => crc32Table[(c ^ byte) & 0xFF]! ^ (c >>> 8),
    crc ^ 0xFFFFFFFF
  ) ^ 0xFFFFFFFF) >>> 0

// ---------------------------------------------------------------------------
// Live implementation — streams the file once, updates three hashers in parallel
// ---------------------------------------------------------------------------

const hashBytes = (
  chunks: Stream.Stream<Uint8Array, FileError>
): Effect.Effect<FileHashes, FileError> =>
  Stream.runFold(
    chunks,
    () => ({
      sha1: createHash("sha1"),
      md5: createHash("md5"),
      crc: 0,
      size: 0
    }),
    (state, chunk) => {
      state.sha1.update(chunk)
      state.md5.update(chunk)
      return {
        ...state,
        crc: crc32Update(state.crc, chunk),
        size: state.size + chunk.length
      }
    }
  ).pipe(
    Effect.map((state) => ({
      sha1: Sha1.make(state.sha1.digest("hex")),
      md5: Md5.make(state.md5.digest("hex")),
      crc32: Crc32.make(state.crc.toString(16).padStart(8, "0")),
      sizeBytes: ByteSize.make(state.size)
    }))
  )

export const HasherLive: Layer.Layer<Hasher, never, Files> = Layer.effect(Hasher)(
  Effect.gen(function*() {
    const files = yield* Files

    return {
      hashFile: (path: AbsolutePath) =>
        hashBytes(files.read(path)).pipe(
          Effect.mapError((cause) => new HasherError({ path, cause })),
          Effect.annotateSpans("hash.path", path),
          Effect.withSpan("store/Hasher.hashFile")
        )
    }
  })
)
