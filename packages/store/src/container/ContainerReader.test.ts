import { Effect, Layer } from "effect"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { DiscExtractor } from "../DiscExtractor.ts"
import { filesFrom } from "../testFiles.ts"
import { AbsolutePath, Sha1 } from "../values.ts"
import { ContainerReader } from "./ContainerReader.ts"

// The test plays the shell: it decides these bytes came from files, and it
// decides what unpacking a disc yields.
const fixtures = resolve(import.meta.dirname, "../../test/fixtures/container")
const at = (name: string) => AbsolutePath.make(`/${name}`)

const contents = new Map(
  ["game.sfc", "single.zip", "stored.zip", "multi.zip", "tiny.chd"].map((
    name
  ) => [`/${name}`, new Uint8Array(readFileSync(resolve(fixtures, name)))])
)

/** One track, whose bytes the tiny.chd fixture was built from. */
const TRACK = new Uint8Array(
  Array.from({ length: 2352 * 16 }, (_, i) => (i * 7 + 3) % 256)
)

const extractor: Layer.Layer<DiscExtractor> = Layer.succeed(DiscExtractor)({
  tracksOf: () => Effect.succeed([TRACK])
})

const read = (name: string) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const reader = yield* ContainerReader
      return yield* reader.read(at(name))
    }).pipe(
      Effect.provide(
        ContainerReader.layer.pipe(
          Layer.provide(Layer.mergeAll(filesFrom(contents), extractor))
        )
      )
    )
  )

describe("ContainerReader", () => {
  test("a rom that is not an archive reads as raw", async () => {
    expect((await read("game.sfc"))._tag).toBe("Raw")
  })

  test("a zip still reads from its member", async () => {
    const reading = await read("single.zip")

    expect(reading._tag).toBe("Archive")
    if (reading._tag !== "Archive") return
    expect(reading.hashes.sha1).toBe(Sha1.make("00ac137fa46e7245d6f1025c337383fe5d609628"))
  })

  // A chd cannot be read from its bytes: the hashes in its header cover the
  // compressed image, and Redump publishes the hash of the track data. The only
  // way to know what it holds is to unpack it.
  test("a chd is identified from the data inside it, not its header", async () => {
    const reading = await read("tiny.chd")

    expect(reading._tag).toBe("Archive")
    if (reading._tag !== "Archive") return
    expect(reading.encoding).toBe("chd")
    expect(reading.hashes.sha1).toBe(Sha1.make("d76d3213fcc8018111fed9d85f5c6c0752ca3e02"))
  })
})
