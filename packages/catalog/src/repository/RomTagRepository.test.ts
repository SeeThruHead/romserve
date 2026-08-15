import { Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import type { Sha1, TagString } from "../schema/primitives.ts"
import type { Rom, RomTag } from "../schema/rows.ts"
import { migrations as catalogMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { AbsolutePath, ByteSize, RomFormat, SystemSlug } from "../values.ts"
import { RomRepository } from "./RomRepository.ts"
import { RomTagRepository } from "./RomTagRepository.ts"

const TestLayer = Layer.merge(RomTagRepository.Default, RomRepository.Default).pipe(
  Layer.provideMerge(TestDatabase.migratorFor(catalogMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

const sha1A = "a".repeat(40) as Sha1
const sha1B = "b".repeat(40) as Sha1

const romA: Rom = {
  _tag: "Unidentified",
  sha1: sha1A,
  canonicalSha1: sha1A,
  encoding: "raw",
  system: SystemSlug.make("snes"),
  sourcePath: AbsolutePath.make("/roms/a.sfc"),
  displayNameOverride: null,
  part: null,
  sizeBytes: ByteSize.make(1024),
  format: RomFormat.make("sfc")
}

const romB: Rom = {
  ...romA,
  sha1: sha1B,
  canonicalSha1: sha1B,
  sourcePath: AbsolutePath.make("/roms/b.sfc")
}

const tag = (v: string) => v as TagString

const tagsForA: ReadonlyArray<RomTag> = [
  { sha1: sha1A, tag: tag("region:usa"), origin: "dat" },
  { sha1: sha1A, tag: tag("genre:rpg"), origin: "inference" }
]

const tagsForB: ReadonlyArray<RomTag> = [
  { sha1: sha1B, tag: tag("region:eur"), origin: "dat" }
]

describe("RomTagRepository", () => {
  test("insertMany + findBySha1 round-trips the set", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const roms = yield* RomRepository
        const tags = yield* RomTagRepository
        yield* roms.upsert(romA)
        yield* tags.insertMany(tagsForA)
        return yield* tags.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(new Set(result)).toEqual(new Set(tagsForA))
  })

  test("duplicate (sha1, tag) pairs are a no-op", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const roms = yield* RomRepository
        const tags = yield* RomTagRepository
        yield* roms.upsert(romA)
        yield* tags.insertMany(tagsForA)
        yield* tags.insertMany(tagsForA)
        return yield* tags.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toHaveLength(tagsForA.length)
    expect(new Set(result)).toEqual(new Set(tagsForA))
  })

  test("deleteBySha1 clears that rom's tags but leaves others", async () => {
    const [leftover, cleared] = await Effect.runPromise(
      Effect.gen(function*() {
        const roms = yield* RomRepository
        const tags = yield* RomTagRepository
        yield* roms.upsert(romA)
        yield* roms.upsert(romB)
        yield* tags.insertMany([...tagsForA, ...tagsForB])
        yield* tags.deleteBySha1(sha1A)
        const forA = yield* tags.findBySha1(sha1A)
        const forB = yield* tags.findBySha1(sha1B)
        return [forB, forA] as const
      }).pipe(Effect.provide(TestLayer))
    )

    expect(cleared).toEqual([])
    expect(new Set(leftover)).toEqual(new Set(tagsForB))
  })

  test("insertMany([]) is a no-op", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const tags = yield* RomTagRepository
        yield* tags.insertMany([])
        return yield* tags.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual([])
  })

  test("Schema rejects a tag without a namespace", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const roms = yield* RomRepository
        const tags = yield* RomTagRepository
        yield* roms.upsert(romA)
        yield* tags.insertMany([{ sha1: sha1A, tag: tag("region"), origin: null }])
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
