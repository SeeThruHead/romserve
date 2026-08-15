import { Context, Data, Effect, Layer } from "effect"
import { createHash } from "node:crypto"
import { DiscExtractor } from "../DiscExtractor.ts"
import { Files } from "../Files.ts"
import { ByteSize, Md5, Sha1 } from "../values.ts"
import type { AbsolutePath } from "../values.ts"
import type { ContainerReading, Digests } from "./index.ts"
import { crc32Of, readContainer } from "./index.ts"

export class ContainerError extends Data.TaggedError("ContainerError")<{
  readonly path: AbsolutePath
  readonly detail: string
}> {}

const CHD_MAGIC = "MComprHD"

const isChd = (head: Uint8Array): boolean =>
  new TextDecoder("latin1").decode(head.subarray(0, 8)) === CHD_MAGIC

/** node:crypto is a pure function of bytes here, not a way of reaching anything. */
const digestsOf = (data: Buffer): Digests & { readonly sizeBytes: ByteSize } => ({
  sha1: Sha1.make(createHash("sha1").update(data).digest("hex")),
  md5: Md5.make(createHash("md5").update(data).digest("hex")),
  crc32: crc32Of(data),
  sizeBytes: ByteSize.make(data.length)
})

/**
 * Reads what a file actually holds.
 *
 * A zip can be answered from its bytes. A chd cannot: its header hashes cover
 * the compressed image while the DAT publishes the hash of the track data, so
 * something has to unpack it — and unpacking is a platform capability, declared
 * here and supplied by the shell.
 */
export class ContainerReader extends Context.Service<ContainerReader, {
  readonly read: (path: AbsolutePath) => Effect.Effect<ContainerReading, ContainerError>
}>()("store/ContainerReader") {
  static layer: Layer.Layer<ContainerReader, never, Files | DiscExtractor> = Layer.effect(
    ContainerReader
  )(
    Effect.gen(function*() {
      const files = yield* Files
      const discs = yield* DiscExtractor

      return {
        read: (path) =>
          Effect.gen(function*() {
            const bytes = yield* files.readAll(path)
            if (!isChd(bytes)) return readContainer(bytes)

            const tracks = yield* discs.tracksOf(path)
            if (tracks.length === 0) {
              return yield* Effect.fail(
                new ContainerError({ path, detail: "the disc yielded no track data" })
              )
            }

            // Track 1 is the data track, and it is what identifies the release:
            // the audio tracks that follow are shared between pressings.
            return {
              _tag: "Archive" as const,
              encoding: "chd" as const,
              member: "track 1",
              hashes: digestsOf(Buffer.from(tracks[0]!))
            }
          }).pipe(
            Effect.catchTags({
              FileError: (cause) => Effect.fail(new ContainerError({ path, detail: cause.detail })),
              DiscExtractError: (cause) =>
                Effect.fail(new ContainerError({ path, detail: cause.detail }))
            })
          )
      }
    })
  )
}
