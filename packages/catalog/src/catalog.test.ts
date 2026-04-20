import { describe, test, expect } from "vitest"
import { Effect, Layer, Option } from "effect"
import { resolve } from "node:path"
import { DatCatalog, DatCatalogLive, packagedDatsDir } from "./catalog.ts"

const mixedFixtureDir = resolve(
  import.meta.dirname,
  "../test/fixtures/dats-mixed",
)

const runWith = <A, E>(
  root: string,
  program: Effect.Effect<A, E, DatCatalog>,
): Promise<A> =>
  Effect.runPromise(program.pipe(Effect.provide(DatCatalogLive(root))))

describe("DatCatalog — mixed XML + CMP fixture dir", () => {
  test("loads both systems", async () => {
    const systems = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return [...cat.systems].sort()
      }),
    )
    expect(systems).toEqual(["Nintendo - Pokemon Mini", "Test System"])
  })

  test("lookupBySha1 hits XML DAT entry", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1("3333333333333333333333333333333333333333")
      }),
    )
    expect(Option.isSome(match)).toBe(true)
    const some = Option.getOrThrow(match)
    expect(some.system).toBe("Test System")
    expect(some.game.name).toBe("Test Game (World)")
  })

  test("lookupBySha1 hits CMP DAT entry (case-insensitive)", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1("03c19d49263dff65d655d54b89fc4fdecf56d876")
      }),
    )
    expect(Option.isSome(match)).toBe(true)
    const some = Option.getOrThrow(match)
    expect(some.system).toBe("Nintendo - Pokemon Mini")
    expect(some.game.name).toBe("Mini Running Ant (World)")
  })

  test("lookupByCrc32 hits", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupByCrc32("296DA9BB")
      }),
    )
    expect(Option.isSome(match)).toBe(true)
  })

  test("lookupByMd5 hits", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupByMd5("EF8984F9E252298296F373598CA63E7E")
      }),
    )
    expect(Option.isSome(match)).toBe(true)
  })

  test("unknown hash is None", async () => {
    const match = await runWith(
      mixedFixtureDir,
      Effect.gen(function*() {
        const cat = yield* DatCatalog
        return cat.lookupBySha1("deadbeefdeadbeefdeadbeefdeadbeefdeadbeef")
      }),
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
      }),
    )
    expect(stats.systemCount).toBeGreaterThan(100)
    expect(stats.size).toBeGreaterThan(10_000)
  }, 60_000)
})
