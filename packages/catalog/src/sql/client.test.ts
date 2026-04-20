import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as CatalogSql from "./client.ts"

describe("CatalogSql", () => {
  test("memory layer opens an in-memory SQLite that executes SQL", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql`SELECT 1 as n`
      }).pipe(Effect.provide(CatalogSql.memory)),
    )

    expect(rows).toEqual([{ n: 1 }])
  })

  test("memory layer can create and query a table in one session", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        yield* sql`CREATE TABLE t (id INTEGER PRIMARY KEY, label TEXT)`
        yield* sql`INSERT INTO t (id, label) VALUES (1, 'a'), (2, 'b')`
        return yield* sql`SELECT id, label FROM t ORDER BY id`
      }).pipe(Effect.provide(CatalogSql.memory)),
    )

    expect(rows).toEqual([
      { id: 1, label: "a" },
      { id: 2, label: "b" },
    ])
  })

  test("layer(config) with a custom filename produces a usable client", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql`SELECT 42 as answer`
      }).pipe(Effect.provide(CatalogSql.layer({ filename: ":memory:" }))),
    )

    expect(rows).toEqual([{ answer: 42 }])
  })
})
