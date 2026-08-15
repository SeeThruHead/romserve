import type { AbsolutePath } from "@romserve/kernel"
import { ByteSize, Md5, Sha1 } from "@romserve/kernel"
import { Context, Data, Effect, Layer } from "effect"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ContainerReading, Digests } from "./index.ts"
import { crc32Of, readContainer } from "./index.ts"

export class ContainerError extends Data.TaggedError("ContainerError")<{
  readonly path: AbsolutePath
  readonly detail: string
}> {}

const CHD_MAGIC = "MComprHD"

const isChd = (head: Buffer): boolean => head.subarray(0, 8).toString("latin1") === CHD_MAGIC

const digestsOf = (data: Buffer): Digests & { readonly sizeBytes: ByteSize } => ({
  sha1: Sha1.make(createHash("sha1").update(data).digest("hex")),
  md5: Md5.make(createHash("md5").update(data).digest("hex")),
  crc32: crc32Of(data),
  sizeBytes: ByteSize.make(data.length)
})

/**
 * Unpack the disc and hash the track data, because that is what the DAT
 * publishes. The extracted image is deleted immediately: it exists only long
 * enough to be identified, and it is large.
 */
const readChd = (path: AbsolutePath): ContainerReading => {
  const scratch = mkdtempSync(join(tmpdir(), "romserve-chd-"))
  try {
    // --splitbin, because a DAT lists one entry per track and chdman otherwise
    // merges them into a single file whose hash appears in no DAT anywhere.
    execFileSync(
      "chdman",
      ["extractcd", "--splitbin", "-i", path, "-o", join(scratch, "disc.cue")],
      { stdio: "ignore" }
    )
    const tracks = readdirSync(scratch).filter((name) => name.endsWith(".bin")).toSorted()
    if (tracks.length === 0) throw new Error("chdman produced no track data")

    // Track 1 is the data track, and it is what identifies the release: the
    // audio tracks that follow are shared between pressings.
    return {
      _tag: "Archive",
      encoding: "chd",
      member: tracks[0]!,
      hashes: digestsOf(readFileSync(join(scratch, tracks[0]!)))
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/**
 * Reads what a file actually holds.
 *
 * A zip can be answered from its bytes; a chd cannot. Its header hashes cover
 * the compressed image, while the DAT publishes the hash of the track data, so
 * the only way to know what it holds is to unpack it — which needs a path, a
 * subprocess and somewhere to put the result. Hence a service rather than a
 * function.
 */
export class ContainerReader extends Context.Service<ContainerReader, {
  readonly read: (path: AbsolutePath) => Effect.Effect<ContainerReading, ContainerError>
}>()("core/ContainerReader") {
  static layer: Layer.Layer<ContainerReader> = Layer.succeed(ContainerReader)({
    read: (path) =>
      Effect.try({
        try: () => {
          const file = readFileSync(path)
          return isChd(file) ? readChd(path) : readContainer(file)
        },
        catch: (cause) =>
          new ContainerError({
            path,
            detail: cause instanceof Error ? cause.message : String(cause)
          })
      })
  })
}
