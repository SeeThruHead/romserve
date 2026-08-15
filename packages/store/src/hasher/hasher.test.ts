import { Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import { filesFrom } from "../testFiles.ts"
import { AbsolutePath } from "../values.ts"
import { Hasher, HasherLive } from "./hasher.ts"

// The bytes the fixture used to hold. Kept here rather than on disk: the hasher
// hashes bytes, and where they came from is the shell's business.
const HELLO = new TextEncoder().encode("hello world\n")
const helloPath = AbsolutePath.make("/hello.txt")

const withFiles = <A, E>(effect: Effect.Effect<A, E, Hasher>) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(
        HasherLive.pipe(Layer.provide(filesFrom(new Map([[helloPath, HELLO]]))))
      )
    )
  )

describe("Hasher", () => {
  test("computes sha1, crc32, md5 over a file in one pass", async () => {
    const result = await withFiles(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(helloPath)
      })
    )

    expect(result.sha1).toBe("22596363b3de40b06f981fb85d82312e8c0ed511")
    expect(result.md5).toBe("6f5902ac237024bdd0c176cb93063dc4")
    expect(result.crc32).toBe("af083b2d")
  })

  // The stream already sees every byte, so the size costs nothing here and
  // saves a stat later. Everything downstream needs it: a size budget cannot
  // fit a card out of roms that all claim to weigh nothing.
  test("counts the bytes it hashed", async () => {
    const result = await withFiles(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(helloPath)
      })
    )

    expect(result.sizeBytes).toBe(HELLO.length)
    expect(result.sizeBytes).toBeGreaterThan(0)
  })

  test("fails with a typed error for missing files", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        return yield* hasher.hashFile(AbsolutePath.make("/does-not-exist"))
      }).pipe(
        Effect.provide(HasherLive.pipe(Layer.provide(filesFrom(new Map()))))
      )
    )

    expect(exit._tag).toBe("Failure")
  })
})
