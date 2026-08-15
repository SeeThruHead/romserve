import { Effect, Layer, Option } from "effect"
import { describe, expect, test } from "vitest"
import type { GameId } from "../schema/primitives.ts"
import type { Game } from "../schema/rows.ts"
import { migrations as catalogMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { Rating, SystemSlug, Year } from "../values.ts"
import { GameRepository } from "./GameRepository.ts"

const TestLayer = GameRepository.Default.pipe(
  Layer.provideMerge(TestDatabase.migratorFor(catalogMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

const idA = 1 as GameId
const idB = 2 as GameId

const gameA: Game = {
  id: idA,
  title: "The Legend of Zelda",
  system: SystemSlug.make("snes"),
  year: Year.make(1991),
  ratingIgdb: Rating.make(9.3),
  ratingMoby: Rating.make(8.7),
  ratingUser: Rating.make(10)
}

describe("GameRepository", () => {
  test("upsert → findById round-trips the row through Schema", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.upsert(gameA)
        return yield* repo.findById(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) {
      expect(result.value).toEqual(gameA)
    }
  })

  test("upsert on an existing id replaces the row (idempotent)", async () => {
    const updated: Game = {
      ...gameA,
      title: "Zelda Remastered",
      year: Year.make(2003),
      ratingUser: Rating.make(9)
    }

    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.upsert(gameA)
        yield* repo.upsert(updated)
        return yield* repo.findById(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) {
      expect(result.value).toEqual(updated)
    }
  })

  test("findById on a missing id returns Option.none", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        return yield* repo.findById(idB)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual(Option.none())
  })

  test("deleteById removes the row", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.upsert(gameA)
        yield* repo.deleteById(idA)
        return yield* repo.findById(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual(Option.none())
  })

  test("upsert rejects malformed input before hitting SQL (non-positive id)", async () => {
    const badGame = { ...gameA, id: 0 as GameId }

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.upsert(badGame)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })

  test("upsert rejects malformed input before hitting SQL (bad system slug)", async () => {
    const badGame = { ...gameA, system: "Super Nintendo" as unknown as Game["system"] }

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.upsert(badGame)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })

  test("findById rejects malformed id before hitting SQL", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* GameRepository
        yield* repo.findById(-1 as GameId)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
