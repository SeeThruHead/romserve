import { Context, Data, Effect, Layer } from "effect"
import type { Option } from "effect"
import * as Schema from "effect/Schema"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { SmartCollectionRow } from "../schema/collection.ts"
import { CollectionId } from "../schema/primitives.ts"
import { referencedCollections } from "../schema/query.ts"

/**
 * A collection cannot be deleted while another names it — through `sourceId` or
 * a `NotIn` filter. Blocking is simpler than allowing it and warning, and it is
 * the safer half of the choice: nothing silently breaks at the next projection.
 */
export class CollectionInUse extends Data.TaggedError("CollectionInUse")<{
  readonly id: CollectionId
  readonly dependents: ReadonlyArray<CollectionId>
}> {
  override get message(): string {
    return `collection ${this.id} is referenced by ${this.dependents.join(", ")}`
  }
}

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
  readonly deleteById: (
    id: CollectionId
  ) => Effect.Effect<void, Schema.SchemaError | SqlError | CollectionInUse>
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

      /** Derived from the query on every upsert, so it cannot drift from it. */
      const rewriteRefs = (collection: SmartCollectionRow) =>
        Effect.gen(function*() {
          const referenced = new Set([
            ...referencedCollections(collection.query),
            ...(collection.sourceId === null ? [] : [collection.sourceId])
          ])
          yield* sql`DELETE FROM smart_collection_refs WHERE collection_id = ${collection.id}`
          yield* Effect.forEach(
            Array.from(referenced),
            (references) =>
              sql`
                INSERT INTO smart_collection_refs ${
                sql.insert({ collectionId: collection.id, referencesId: references })
              }
              `,
            { discard: true }
          )
        })

      const dependentsOf = (id: CollectionId) =>
        sql<{ collectionId: CollectionId }>`
          SELECT collection_id AS "collectionId" FROM smart_collection_refs
          WHERE references_id = ${id}
        `

      return {
        upsert: Effect.fn("collections/SmartCollectionRepository.upsert")(
          function*(collection: SmartCollectionRow) {
            yield* Effect.annotateCurrentSpan("collection.id", collection.id)
            yield* upsertSchema(collection)
            return yield* rewriteRefs(collection)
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
            const dependents = yield* dependentsOf(id)
            if (dependents.length > 0) {
              return yield* Effect.fail(
                new CollectionInUse({ id, dependents: dependents.map((row) => row.collectionId) })
              )
            }
            return yield* deleteByIdSchema(id)
          }
        )
      }
    })
  )
}
