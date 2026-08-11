import { AbsolutePath, Crc32, Md5, Sha1 } from "@romserve/kernel"
import { Effect, Option } from "effect"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { DatCatalog, DatCatalogLive, packagedDatsDir } from "./catalog.ts"

const mixedFixtureDir = resolve(
  import.meta.dirname,
  "../test/fixtures/dats-mixed"
)

const runWith = <A, E>(
  root: string,
  program: Effect.Effect<A, E, DatCatalog>
): Promise<A> =>
  Effect.runPromise(program.pipe(Effect.provide(DatCatalogLive(AbsolutePath.make(root)))))

describe("DatCatalog — mixed XML + CMP fixture dir", () => {
  test("loads both systems", async () => {
    const systems = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return [...cat.systems].toSorted()
      })
    )
    expect(systems).toEqual(["Nintendo - Pokemon Mini", "Test System"])
  })

  test("lookupBySha1 hits XML DAT entry", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1(Sha1.make("3333333333333333333333333333333333333333"))
      })
    )
    expect(Option.isSome(match)).toBe(true)
    const some = Option.getOrThrow(match)
    expect(some.datName).toBe("Test System")
    expect(some.game.name).toBe("Test Game (World)")
  })

  test("lookupBySha1 hits CMP DAT entry", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1(Sha1.make("03c19d49263dff65d655d54b89fc4fdecf56d876"))
      })
    )
    expect(Option.isSome(match)).toBe(true)
    const some = Option.getOrThrow(match)
    expect(some.datName).toBe("Nintendo - Pokemon Mini")
    expect(some.game.name).toBe("Mini Running Ant (World)")
  })

  test("lookupByCrc32 hits", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupByCrc32(Crc32.make("296da9bb"))
      })
    )
    expect(Option.isSome(match)).toBe(true)
  })

  test("lookupByMd5 hits", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupByMd5(Md5.make("ef8984f9e252298296f373598ca63e7e"))
      })
    )
    expect(Option.isSome(match)).toBe(true)
  })

  test("unknown hash is None", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1(Sha1.make("deadbeefdeadbeefdeadbeefdeadbeefdeadbeef"))
      })
    )
    expect(Option.isNone(match)).toBe(true)
  })
})

describe("DatCatalog — full packaged dats dir", () => {
  test("loads every shipped DAT with >10k total games", async () => {
    const stats = await runWith(
      packagedDatsDir(),
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return { size: cat.size, systemCount: cat.systems.length }
      })
    )
    expect(stats.systemCount).toBeGreaterThan(100)
    expect(stats.size).toBeGreaterThan(10_000)
  }, 60_000)
})
