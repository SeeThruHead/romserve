import { catalogMigrations, GameRepository, SystemSlug } from "@romserve/catalog"
import type { GameId } from "@romserve/catalog"
import { collectionsMigrations, SmartCollectionRepository } from "@romserve/collections"
import type { CollectionId, MaterializedCollectionRow } from "@romserve/collections"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as TestDatabase from "./testDatabase.test-support.ts"
import { AbsolutePath, PathTemplate, Seed, Year } from "./values.ts"

const collectionRow: MaterializedCollectionRow = {
  id: 1 as CollectionId,
  name: "spans",
  query: { filters: [], operators: [] },
  sourceId: null,
  layout: {
    defaults: {
      folderTemplate: PathTemplate.make("{system}/"),
      filenameTemplate: PathTemplate.make("{title}.{ext}"),
      allowedFormats: null,
      convertFrom: null
    },
    systems: {},
    systemAliases: {},
    ordinalFolders: false,
    sidecars: [],
    sanitize: "none"
  },
  path: AbsolutePath.make("/mnt/spans"),
  materialization: "materialized" as const,
  seed: Seed.make(1),
  systemWeights: {},
  genreWeights: {}
}

const Migrations = TestDatabase.migratorFor({ ...catalogMigrations, ...collectionsMigrations })

const OneClient = Layer.mergeAll(
  GameRepository.Default,
  SmartCollectionRepository.Default
).pipe(
  Layer.provide(Migrations),
  Layer.provideMerge(TestDatabase.memory)
)

describe("one database client serves every domain", () => {
  test("a single transaction spans a catalog write and a collections write", async () => {
    const counts = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        const games = yield* GameRepository
        const collections = yield* SmartCollectionRepository

        yield* Effect.gen(function*() {
          yield* games.upsert({
            id: 1 as GameId,
            title: "Chrono Trigger",
            system: SystemSlug.make("snes"),
            year: Year.make(1995),
            ratingIgdb: null,
            ratingMoby: null,
            ratingUser: null
          })
          yield* collections.upsert(collectionRow)
        }).pipe(sql.withTransaction)

        const gameRows = yield* sql<{ n: number }>`SELECT count(*) as n FROM games`
        const collectionRows = yield* sql<
          { n: number }
        >`SELECT count(*) as n FROM smart_collections`

        return { games: gameRows[0]!.n, collections: collectionRows[0]!.n }
      }).pipe(Effect.provide(OneClient), Effect.orDie) as Effect.Effect<
        { games: number; collections: number }
      >
    )

    expect(counts).toEqual({ games: 1, collections: 1 })
  })

  test("both domains' tables live in the same database", async () => {
    const tables = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        const rows = yield* sql<
          { name: string }
        >`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`
        return rows.map((r) => r.name)
      }).pipe(Effect.provide(OneClient), Effect.orDie) as Effect.Effect<ReadonlyArray<string>>
    )

    expect(tables).toContain("games")
    expect(tables).toContain("smart_collections")
  })

  test("a failure rolls back writes in both domains together", async () => {
    const counts = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        const games = yield* GameRepository
        const collections = yield* SmartCollectionRepository

        yield* Effect.gen(function*() {
          yield* games.upsert({
            id: 2 as GameId,
            title: "Doomed",
            system: SystemSlug.make("snes"),
            year: Year.make(1995),
            ratingIgdb: null,
            ratingMoby: null,
            ratingUser: null
          })
          yield* collections.upsert(collectionRow)
          return yield* Effect.fail(new Error("abort"))
        }).pipe(sql.withTransaction, Effect.ignore)

        const gameRows = yield* sql<{ n: number }>`SELECT count(*) as n FROM games`
        const collectionRows = yield* sql<
          { n: number }
        >`SELECT count(*) as n FROM smart_collections`

        return { games: gameRows[0]!.n, collections: collectionRows[0]!.n }
      }).pipe(Effect.provide(OneClient), Effect.orDie) as Effect.Effect<
        { games: number; collections: number }
      >
    )

    expect(counts).toEqual({ games: 0, collections: 0 })
  })
})
