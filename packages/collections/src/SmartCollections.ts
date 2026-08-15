import { Context, Effect, Layer, type Option } from "effect"
import type * as Schema from "effect/Schema"
import type * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import type { CollectionInUse } from "./repository/SmartCollectionRepository.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { SmartCollectionRow } from "./schema/collection.ts"
import type { CollectionId } from "./schema/primitives.ts"

/**
 * Defining and looking up collections.
 *
 * Verbs, not a repository: how a collection is stored — one table, two, a
 * document, a remote service — is nobody else's business, and a caller that
 * knew would pin this module to its current shape forever.
 */
export class SmartCollections extends Context.Service<SmartCollections, {
  readonly define: (
    collection: SmartCollectionRow
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly get: (
    id: CollectionId
  ) => Effect.Effect<Option.Option<SmartCollectionRow>, Schema.SchemaError | SqlError>
  readonly list: () => Effect.Effect<
    ReadonlyArray<SmartCollectionRow>,
    Schema.SchemaError | SqlError
  >
  readonly remove: (
    id: CollectionId
  ) => Effect.Effect<void, Schema.SchemaError | SqlError | CollectionInUse>
}>()("collections/SmartCollections") {
  static layer: Layer.Layer<SmartCollections, never, Client.SqlClient> = Layer.effect(
    SmartCollections
  )(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository

      return {
        define: repository.upsert,
        get: repository.findById,
        list: repository.list,
        remove: repository.deleteById
      }
    })
  ).pipe(Layer.provide(SmartCollectionRepository.Default))
}
