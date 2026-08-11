import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

/**
 * Which collections a collection depends on.
 *
 * A `NotIn` filter names another collection from inside the query JSON, where
 * the foreign key system cannot see it — so deleting the referenced collection
 * used to succeed, and the break only appeared at the next projection.
 *
 * The query stays JSON: it is a variant document, always read whole, and Effect
 * Schema validates it on decode. Normalising the query language to satisfy the
 * FK system would be the wrong way round. This table is derived from the query
 * on every upsert instead.
 */
export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient

  yield* sql`
    CREATE TABLE smart_collection_refs (
      collection_id INTEGER NOT NULL
        REFERENCES smart_collections(id) ON DELETE CASCADE,
      references_id INTEGER NOT NULL
        REFERENCES smart_collections(id),
      PRIMARY KEY (collection_id, references_id)
    )
  `
  yield* sql`CREATE INDEX idx_collection_refs_references ON smart_collection_refs(references_id)`
})
