import { Effect, Layer, Option } from "effect"
import { describe, expect, test } from "vitest"
import type { Sha1 } from "../schema/primitives.ts"
import type { Rom } from "../schema/rows.ts"
import { migrations as catalogMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { AbsolutePath, RomFormat, SystemSlug } from "../values.ts"
import { RomRepository } from "./RomRepository.ts"

const TestLayer = RomRepository.Default.pipe(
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
  sourcePath: AbsolutePath.make("/roms/zelda.sfc"),
  displayNameOverride: null,
  part: null,
  sizeBytes: 1_048_576,
  format: RomFormat.make("sfc")
}

describe("RomRepository", () => {
  test("upsert → findBySha1 round-trips the row through Schema", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        yield* repo.upsert(romA)
        return yield* repo.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) {
      expect(result.value).toEqual(romA)
    }
  })

  test("upsert on an existing sha1 replaces the row (idempotent)", async () => {
    const updated: Rom = {
      ...romA,
      sourcePath: AbsolutePath.make("/roms/zelda-renamed.sfc"),
      sizeBytes: 2_000_000
    }

    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        yield* repo.upsert(romA)
        yield* repo.upsert(updated)
        return yield* repo.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) {
      expect(result.value).toEqual(updated)
    }
  })

  test("findBySha1 on a missing sha1 returns Option.none", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        return yield* repo.findBySha1(sha1B)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual(Option.none())
  })

  test("deleteBySha1 removes the row", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        yield* repo.upsert(romA)
        yield* repo.deleteBySha1(sha1A)
        return yield* repo.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual(Option.none())
  })

  test("upsert rejects malformed input before hitting SQL (bad sha1)", async () => {
    const badRom = { ...romA, sha1: "not-a-sha1" as unknown as Sha1 }

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        yield* repo.upsert(badRom)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })

  test("findBySha1 rejects malformed sha1 before hitting SQL", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* RomRepository
        yield* repo.findBySha1("xyz" as Sha1)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
