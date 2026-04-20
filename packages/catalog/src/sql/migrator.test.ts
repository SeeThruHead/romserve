import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as CatalogSql from "./client.ts"
import * as CatalogMigrator from "./migrator.ts"

const TestLayer = CatalogMigrator.layer.pipe(Layer.provideMerge(CatalogSql.memory))

describe("CatalogMigrator", () => {
  test("creates the sql_migrations ledger table on a fresh DB", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql<{ name: string }>`
          SELECT name FROM sqlite_master
          WHERE type = 'table' AND name = 'sql_migrations'
        `
      }).pipe(Effect.provide(TestLayer)),
    )

    expect(rows).toEqual([{ name: "sql_migrations" }])
  })

  test("records every migration exactly once in the ledger", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql<{ name: string }>`
          SELECT name FROM sql_migrations ORDER BY migration_id
        `
      }).pipe(Effect.provide(TestLayer)),
    )

    expect(rows).toEqual([{ name: "initial" }])
  })

  test("is idempotent when the Layer is built twice against the same DB", async () => {
    const sharedClient = CatalogSql.memory
    const first = CatalogMigrator.layer.pipe(Layer.provideMerge(sharedClient))
    const second = CatalogMigrator.layer.pipe(Layer.provideMerge(sharedClient))

    const result = await Effect.runPromise(
      Effect.gen(function*() {
        yield* Layer.build(first)
        yield* Layer.build(second)
        return "ok"
      }).pipe(Effect.scoped),
    )

    expect(result).toBe("ok")
  })
})
