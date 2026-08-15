import { Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import type { GameId, TagString } from "../schema/primitives.ts"
import type { Game, GameTag } from "../schema/rows.ts"
import { migrations as catalogMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { SystemSlug, Year } from "../values.ts"
import { GameRepository } from "./GameRepository.ts"
import { GameTagRepository } from "./GameTagRepository.ts"

const TestLayer = Layer.merge(GameTagRepository.Default, GameRepository.Default).pipe(
  Layer.provideMerge(TestDatabase.migratorFor(catalogMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

const idA = 1 as GameId
const idB = 2 as GameId

const gameA: Game = {
  id: idA,
  title: "Game A",
  system: SystemSlug.make("snes"),
  year: Year.make(1991),
  ratingIgdb: null,
  ratingMoby: null,
  ratingUser: null
}

const gameB: Game = { ...gameA, id: idB, title: "Game B" }

const tag = (v: string) => v as TagString

const tagsForA: ReadonlyArray<GameTag> = [
  { gameId: idA, tag: tag("region:usa"), origin: "dat" },
  { gameId: idA, tag: tag("genre:rpg"), origin: "inference" }
]

const tagsForB: ReadonlyArray<GameTag> = [
  { gameId: idB, tag: tag("region:eur"), origin: "dat" }
]

describe("GameTagRepository", () => {
  test("insertMany + findByGameId round-trips the set", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const games = yield* GameRepository
        const tags = yield* GameTagRepository
        yield* games.upsert(gameA)
        yield* tags.insertMany(tagsForA)
        return yield* tags.findByGameId(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(new Set(result)).toEqual(new Set(tagsForA))
  })

  test("duplicate (game_id, tag) pairs are a no-op", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const games = yield* GameRepository
        const tags = yield* GameTagRepository
        yield* games.upsert(gameA)
        yield* tags.insertMany(tagsForA)
        yield* tags.insertMany(tagsForA)
        return yield* tags.findByGameId(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toHaveLength(tagsForA.length)
    expect(new Set(result)).toEqual(new Set(tagsForA))
  })

  test("deleteByGameId clears that game's tags but leaves others", async () => {
    const [leftover, cleared] = await Effect.runPromise(
      Effect.gen(function*() {
        const games = yield* GameRepository
        const tags = yield* GameTagRepository
        yield* games.upsert(gameA)
        yield* games.upsert(gameB)
        yield* tags.insertMany([...tagsForA, ...tagsForB])
        yield* tags.deleteByGameId(idA)
        const forA = yield* tags.findByGameId(idA)
        const forB = yield* tags.findByGameId(idB)
        return [forB, forA] as const
      }).pipe(Effect.provide(TestLayer))
    )

    expect(cleared).toEqual([])
    expect(new Set(leftover)).toEqual(new Set(tagsForB))
  })

  test("insertMany([]) is a no-op", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const tags = yield* GameTagRepository
        yield* tags.insertMany([])
        return yield* tags.findByGameId(idA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual([])
  })

  test("Schema rejects a tag without a namespace", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const games = yield* GameRepository
        const tags = yield* GameTagRepository
        yield* games.upsert(gameA)
        yield* tags.insertMany([{ gameId: idA, tag: tag("region"), origin: null }])
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
