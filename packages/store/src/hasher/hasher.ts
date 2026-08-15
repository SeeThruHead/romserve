import { ByteSize, Crc32, Md5, Sha1 } from "@romserve/kernel"
import type { AbsolutePath } from "@romserve/kernel"
import { Context, Data, Effect, Layer } from "effect"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"

export class HasherError extends Data.TaggedError("HasherError")<{
  readonly path: AbsolutePath
  readonly cause: unknown
}> {}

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

const hashFile = (path: AbsolutePath): Effect.Effect<FileHashes, HasherError> =>
  Effect.tryPromise({
    try: () =>
      new Promise<FileHashes>((resolve, reject) => {
        const sha1 = createHash("sha1")
        const md5 = createHash("md5")
        let crc = 0
        let size = 0

        const stream = createReadStream(path)
        stream.on("data", (chunk: Buffer | string) => {
          const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk
          sha1.update(buf)
          md5.update(buf)
          crc = crc32Update(crc, buf)
          size += buf.length
        })
        stream.on("error", reject)
        stream.on("end", () => {
          resolve({
            sha1: Sha1.make(sha1.digest("hex")),
            md5: Md5.make(md5.digest("hex")),
            crc32: Crc32.make(crc.toString(16).padStart(8, "0")),
            sizeBytes: ByteSize.make(size)
          })
        })
      }),
    catch: (cause) => new HasherError({ path, cause })
  })

export const HasherLive: Layer.Layer<Hasher> = Layer.succeed(Hasher, {
  hashFile: (path: AbsolutePath) =>
    hashFile(path).pipe(
      Effect.annotateSpans("hash.path", path),
      Effect.withSpan("core/Hasher.hashFile")
    )
})
