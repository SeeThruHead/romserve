import { AbsolutePath, Sha1 } from "@romserve/kernel"
import { Effect } from "effect"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { ContainerReader } from "./ContainerReader.ts"

const fixtures = resolve(import.meta.dirname, "../../test/fixtures/container")
const at = (name: string) => AbsolutePath.make(resolve(fixtures, name))

const read = (name: string) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const reader = yield* ContainerReader
      return yield* reader.read(at(name))
    }).pipe(Effect.provide(ContainerReader.layer))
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
