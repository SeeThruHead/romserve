import { SqliteMigrator } from "@effect/sql-sqlite-bun"
import { catalogMigrations } from "@romserve/catalog"
import { collectionsMigrations } from "@romserve/collections"
import type { Layer } from "effect"
import type * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"

export const layer: Layer.Layer<
  never,
  SqliteMigrator.MigrationError | SqlError,
  Client.SqlClient
> = SqliteMigrator.layer({
  loader: SqliteMigrator.fromRecord({
    ...catalogMigrations,
    ...collectionsMigrations
  }),
  table: "romserve_migrations"
})
