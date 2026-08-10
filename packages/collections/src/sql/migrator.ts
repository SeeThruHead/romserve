import { SqliteMigrator } from "@effect/sql-sqlite-bun"
import type { Layer } from "effect"
import type * as SqlClient from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import smartCollections from "./migrations/001_smart_collections.ts"

export const layer: Layer.Layer<
  never,
  SqliteMigrator.MigrationError | SqlError,
  SqlClient.SqlClient
> = SqliteMigrator.layer({
  loader: SqliteMigrator.fromRecord({
    "1_smart_collections": smartCollections
  }),
  table: "collections_migrations"
})
