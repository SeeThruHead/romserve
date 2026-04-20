import { Context, Data, Effect, Layer } from "effect"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"

export class HasherError extends Data.TaggedError("HasherError")<{
  readonly path: string
  readonly cause: unknown
}> {}

export type FileHashes = {
  readonly sha1: string
  readonly crc32: string
  readonly md5: string
}

export class Hasher extends Context.Service<Hasher, {
  readonly hashFile: (path: string) => Effect.Effect<FileHashes, HasherError>
}>()("Hasher") {}

// ---------------------------------------------------------------------------
// CRC32 — IEEE 802.3 polynomial 0xEDB88320, standard table-driven implementation
// ---------------------------------------------------------------------------

const crc32Table: Uint32Array = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

const crc32Update = (crc: number, chunk: Uint8Array): number => {
  let c = crc ^ 0xFFFFFFFF
  for (let i = 0; i < chunk.length; i++) {
    c = crc32Table[(c ^ chunk[i]!) & 0xFF]! ^ (c >>> 8)
  }
  return (c ^ 0xFFFFFFFF) >>> 0
}

// ---------------------------------------------------------------------------
// Live implementation — streams the file once, updates three hashers in parallel
// ---------------------------------------------------------------------------

const hashFile = (path: string): Effect.Effect<FileHashes, HasherError> =>
  Effect.tryPromise({
    try: () =>
      new Promise<FileHashes>((resolve, reject) => {
        const sha1 = createHash("sha1")
        const md5 = createHash("md5")
        let crc = 0

        const stream = createReadStream(path)
        stream.on("data", (chunk: Buffer | string) => {
          const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk
          sha1.update(buf)
          md5.update(buf)
          crc = crc32Update(crc, buf)
        })
        stream.on("error", reject)
        stream.on("end", () => {
          resolve({
            sha1: sha1.digest("hex"),
            md5: md5.digest("hex"),
            crc32: crc.toString(16).padStart(8, "0"),
          })
        })
      }),
    catch: (cause) => new HasherError({ path, cause }),
  })

export const HasherLive: Layer.Layer<Hasher> = Layer.succeed(Hasher, { hashFile })
