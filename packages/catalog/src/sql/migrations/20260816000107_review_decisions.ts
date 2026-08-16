import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient
  yield* sql`ALTER TABLE import_review ADD COLUMN proposed_game_id INTEGER REFERENCES games(id)`
  yield* sql`CREATE TABLE review_decisions (
    id INTEGER PRIMARY KEY,
    sha1 TEXT NOT NULL,
    proposed_system TEXT,
    proposed_game_id INTEGER,
    proposed_tags TEXT NOT NULL,
    decision TEXT NOT NULL,
    game_id INTEGER,
    title TEXT,
    confirmed_tags TEXT NOT NULL,
    decided_at TEXT NOT NULL
  )`
  yield* sql`CREATE INDEX idx_review_decisions_sha1 ON review_decisions(sha1)`
})
