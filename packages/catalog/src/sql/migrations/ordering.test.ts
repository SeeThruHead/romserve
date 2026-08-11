import { collectionsMigrations } from "@romserve/collections"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as TestDatabase from "../../testing/database.ts"
import { migrations as catalogMigrations } from "./index.ts"

/**
 * The shells run one ledger over every module's migrations. A migration is only
 * applied when its id is above the highest already applied, so a per-module
 * number prefix — catalog at 1xxx, collections at 2xxx — silently stops working
 * the moment catalog gains a migration after collections has run: 1002 sorts
 * below 2001 and is never applied to an existing database.
 */
const idOf = (key: string): number => Number(key.split("_")[0])

describe("migration ordering across modules", () => {
  test("every catalog migration sorts above every collections migration already shipped", () => {
    const catalog = Object.keys(catalogMigrations).map(idOf)
    const collections = Object.keys(collectionsMigrations).map(idOf)

    const latestShipped = Math.max(...catalog.slice(0, 1), ...collections)
    const added = catalog.slice(1)

    added.forEach((id) => expect(id).toBeGreaterThan(latestShipped))
  })

  test("a database at the previous schema gains the new columns", async () => {
    const shipped = {
      "1001_initial": catalogMigrations["1001_initial"],
      ...collectionsMigrations
    }

    const columns = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql<{ name: string }>`SELECT name FROM pragma_table_info('roms')`
      }).pipe(
        Effect.provide(
          TestDatabase.migratorFor({ ...catalogMigrations, ...collectionsMigrations }).pipe(
            Layer.provideMerge(TestDatabase.migratorFor(shipped)),
            Layer.provideMerge(TestDatabase.memory)
          )
        )
      )
    )

    expect(columns.map((c) => c.name)).toContain("canonical_sha1")
    expect(columns.map((c) => c.name)).toContain("encoding")
  })
})
