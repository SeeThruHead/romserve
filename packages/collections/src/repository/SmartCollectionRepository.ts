import { Context, Effect, Layer } from "effect"
import type { Option } from "effect"
import * as Schema from "effect/Schema"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { SmartCollectionRow } from "../schema/collection.ts"
import { CollectionId } from "../schema/primitives.ts"

export class SmartCollectionRepository extends Context.Service<SmartCollectionRepository, {
  readonly upsert: (
    collection: SmartCollectionRow
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly findById: (
    id: CollectionId
  ) => Effect.Effect<Option.Option<SmartCollectionRow>, Schema.SchemaError | SqlError>
  readonly list: () => Effect.Effect<
    ReadonlyArray<SmartCollectionRow>,
    Schema.SchemaError | SqlError
  >
  readonly deleteById: (id: CollectionId) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("collections/SmartCollectionRepository") {
  static Default: Layer.Layer<SmartCollectionRepository, never, Client.SqlClient> = Layer.effect(
    SmartCollectionRepository
  )(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const upsertSchema = SqlSchema.void({
        Request: SmartCollectionRow,
        execute: (request) =>
          sql`
            INSERT INTO smart_collections ${sql.insert(request)}
            ON CONFLICT(id) DO UPDATE SET
              name = excluded.name,
              query = excluded.query,
              source_id = excluded.source_id,
              layout = excluded.layout,
              path = excluded.path,
              materialization = excluded.materialization,
              seed = excluded.seed,
              system_weights = excluded.system_weights,
              genre_weights = excluded.genre_weights
          `
      })

      const findByIdSchema = SqlSchema.findOneOption({
        Request: CollectionId,
        Result: SmartCollectionRow,
        execute: (id) => sql`SELECT * FROM smart_collections WHERE id = ${id}`
      })

      const listSchema = SqlSchema.findAll({
        Request: Schema.Void,
        Result: SmartCollectionRow,
        execute: () => sql`SELECT * FROM smart_collections ORDER BY id`
      })

      const deleteByIdSchema = SqlSchema.void({
        Request: CollectionId,
        execute: (id) => sql`DELETE FROM smart_collections WHERE id = ${id}`
      })

      return {
        upsert: Effect.fn("collections/SmartCollectionRepository.upsert")(
          function*(collection: SmartCollectionRow) {
            yield* Effect.annotateCurrentSpan("collection.id", collection.id)
            return yield* upsertSchema(collection)
          }
        ),
        findById: Effect.fn("collections/SmartCollectionRepository.findById")(
          function*(id: CollectionId) {
            yield* Effect.annotateCurrentSpan("collection.id", id)
            return yield* findByIdSchema(id)
          }
        ),
        list: Effect.fn("collections/SmartCollectionRepository.list")(
          function*() {
            const rows = yield* listSchema(undefined)
            yield* Effect.annotateCurrentSpan("collection.count", rows.length)
            return rows
          }
        ),
        deleteById: Effect.fn("collections/SmartCollectionRepository.deleteById")(
          function*(id: CollectionId) {
            yield* Effect.annotateCurrentSpan("collection.id", id)
            return yield* deleteByIdSchema(id)
          }
        )
      }
    })
  )
}
