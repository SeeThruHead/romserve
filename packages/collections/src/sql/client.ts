import { SqliteClient } from "@effect/sql-sqlite-bun"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"

export type CollectionsSqlConfig = {
  readonly filename: string
}

const camelToSnake = (s: string): string => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const snakeToCamel = (s: string): string =>
  s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

const enableForeignKeys = Layer.effectDiscard(
  Effect.gen(function*() {
    const sql = yield* Client.SqlClient
    yield* sql`PRAGMA foreign_keys = ON`
  })
)

export const layer = (
  config: CollectionsSqlConfig
): Layer.Layer<SqliteClient.SqliteClient | Client.SqlClient, SqlError> =>
  enableForeignKeys.pipe(
    Layer.provideMerge(SqliteClient.layer({
      filename: config.filename,
      transformQueryNames: camelToSnake,
      transformResultNames: snakeToCamel
    }))
  )

export const memory: Layer.Layer<SqliteClient.SqliteClient | Client.SqlClient, SqlError> = layer({
  filename: ":memory:"
})
