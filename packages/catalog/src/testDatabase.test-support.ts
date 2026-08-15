/**
 * A database for this package's own tests. Not exported: a test double is not
 * public API, and a domain that ships one has told its callers what it stores
 * in.
 */
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"

const camelToSnake = (s: string): string => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const snakeToCamel = (s: string): string =>
  s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

const foreignKeys = Layer.effectDiscard(
  Effect.gen(function*() {
    const sql = yield* Client.SqlClient
    yield* sql`PRAGMA foreign_keys = ON`
  })
)

export const memory: Layer.Layer<SqliteClient.SqliteClient | Client.SqlClient, SqlError> =
  foreignKeys.pipe(
    Layer.provideMerge(SqliteClient.layer({
      filename: ":memory:",
      transformQueryNames: camelToSnake,
      transformResultNames: snakeToCamel
    }))
  )

export const migratorFor = (
  migrations: Record<string, Effect.Effect<unknown, SqlError, Client.SqlClient>>
): Layer.Layer<never, SqliteMigrator.MigrationError | SqlError, Client.SqlClient> =>
  SqliteMigrator.layer({
    loader: SqliteMigrator.fromRecord(migrations),
    table: "romserve_migrations"
  })
