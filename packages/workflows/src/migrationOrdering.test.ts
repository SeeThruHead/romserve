import { catalogMigrations } from "@romserve/catalog"
import { collectionsMigrations } from "@romserve/collections"
import { libraryMigrations } from "@romserve/library"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as TestDatabase from "./testDatabase.test-support.ts"

/**
 * The shells run one ledger over every module's migrations, and a migration is
 * only applied when its id is above the highest already applied. So ids are
 * global: a per-module numbering scheme means a migration added to one module
 * can sort below one already applied from another, and is silently skipped on
 * every existing database.
 *
 * The first two — 1001 and 2001 — predate that rule and are what a database in
 * the wild already has.
 */
const shipped = {
  "1001_initial": catalogMigrations["1001_initial"],
  "2001_smart_collections": collectionsMigrations["2001_smart_collections"]
}

const all = { ...catalogMigrations, ...collectionsMigrations, ...libraryMigrations }

const idOf = (key: string): number => Number(key.split("_")[0])

const tableNames = Effect.gen(function*() {
  const sql = yield* Client.SqlClient
  return yield* sql<{ name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name
  `
})

const columnsOf = (table: string) =>
  Effect.gen(function*() {
    const sql = yield* Client.SqlClient
    return yield* sql<{ name: string }>`SELECT name FROM pragma_table_info(${table})`
  })

/** A database that already ran the original pair, then every migration since. */
const upgraded = TestDatabase.migratorFor(all).pipe(
  Layer.provideMerge(TestDatabase.migratorFor(shipped)),
  Layer.provideMerge(TestDatabase.memory)
)

describe("migrations across modules", () => {
  test("no two migrations share an id", () => {
    const ids = Object.keys(all).map(idOf)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test("every migration added since the original pair sorts above both", () => {
    const original = Math.max(...Object.keys(shipped).map(idOf))
    const added = Object.keys(all).map(idOf).filter((id) =>
      !Object.keys(shipped).map(idOf).includes(id)
    )

    added.forEach((id) => expect(id).toBeGreaterThan(original))
  })

  test("a database at the original schema gains the catalog's new columns", async () => {
    const columns = await Effect.runPromise(
      columnsOf("roms").pipe(Effect.provide(upgraded))
    )

    expect(columns.map((c) => c.name)).toContain("canonical_sha1")
    expect(columns.map((c) => c.name)).toContain("encoding")
  })

  test("and the collections' new tables", async () => {
    const tables = await Effect.runPromise(tableNames.pipe(Effect.provide(upgraded)))

    expect(tables.map((t) => t.name)).toContain("smart_collection_refs")
  })
})
