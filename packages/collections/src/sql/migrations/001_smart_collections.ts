import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient

  yield* sql`
    CREATE TABLE smart_collections (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      query TEXT NOT NULL,
      source_id INTEGER REFERENCES smart_collections(id),
      layout TEXT NOT NULL,
      path TEXT NOT NULL,
      materialization TEXT NOT NULL,
      seed INTEGER NOT NULL,
      system_weights TEXT NOT NULL,
      genre_weights TEXT NOT NULL
    )
  `

  yield* sql`CREATE INDEX smart_collections_source_id ON smart_collections(source_id)`
})
