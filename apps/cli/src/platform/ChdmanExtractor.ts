import { DiscExtractError, DiscExtractor } from "@romserve/store"
import { Effect, Layer } from "effect"
import { execFile } from "node:child_process"
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)

/**
 * The shell's answer to the store's DiscExtractor: MAME's chdman.
 *
 * `--splitbin` matters. Without it chdman merges every track into one file
 * whose hash appears in no DAT, so any disc carrying audio tracks identifies as
 * nothing.
 *
 * The extraction is deleted immediately: it exists only long enough to be
 * hashed, and a psx image is hundreds of megabytes.
 */
export const layer: Layer.Layer<DiscExtractor> = Layer.succeed(DiscExtractor)({
  tracksOf: (path) =>
    Effect.tryPromise({
      try: async () => {
        const scratch = await mkdtemp(join(tmpdir(), "romserve-chd-"))
        try {
          await run("chdman", [
            "extractcd",
            "--splitbin",
            "-i",
            path,
            "-o",
            join(scratch, "disc.cue")
          ])
          const tracks = (await readdir(scratch)).filter((name) => name.endsWith(".bin")).toSorted()
          return await Promise.all(
            tracks.map(async (name) => new Uint8Array(await readFile(join(scratch, name))))
          )
        } finally {
          await rm(scratch, { recursive: true, force: true })
        }
      },
      catch: (cause) =>
        new DiscExtractError({
          path,
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })
})
