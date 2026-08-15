import { AbsolutePath } from "@romserve/kernel"
import { Effect } from "effect"
import { statSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { Hasher, HasherLive } from "./hasher.ts"

const fixturesDir = resolve(import.meta.dirname, "../../test/fixtures/hasher")
const helloPath = resolve(fixturesDir, "hello.txt")

describe("Hasher", () => {
  test("computes sha1, crc32, md5 over a file in one pass", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(AbsolutePath.make(helloPath))
      }).pipe(Effect.provide(HasherLive))
    )

    expect(result.sha1).toBe("22596363b3de40b06f981fb85d82312e8c0ed511")
    expect(result.md5).toBe("6f5902ac237024bdd0c176cb93063dc4")
    expect(result.crc32).toBe("af083b2d")
  })

  // The stream already sees every byte, so the size costs nothing here and
  // saves a stat later. Everything downstream needs it: a size budget cannot
  // fit a card out of roms that all claim to weigh nothing.
  test("counts the bytes it hashed", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(AbsolutePath.make(helloPath))
      }).pipe(Effect.provide(HasherLive))
    )

    expect(result.sizeBytes).toBe(statSync(helloPath).size)
    expect(result.sizeBytes).toBeGreaterThan(0)
  })

  test("fails with a typed error for missing files", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(AbsolutePath.make(resolve(fixturesDir, "does-not-exist")))
      }).pipe(Effect.provide(HasherLive))
    )

    expect(exit._tag).toBe("Failure")
  })
})
