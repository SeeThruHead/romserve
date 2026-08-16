import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient

  yield* sql`
    CREATE TABLE user_library (
      game_id INTEGER NOT NULL PRIMARY KEY,
      status TEXT,
      favorited INTEGER,
      added_at TEXT,
      last_played_at TEXT
    )
  `
})
