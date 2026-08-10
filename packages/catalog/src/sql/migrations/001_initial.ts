import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient

  yield* sql`
    CREATE TABLE games (
      id INTEGER PRIMARY KEY,
      title TEXT,
      system TEXT,
      year INTEGER,
      rating_igdb REAL,
      rating_moby REAL,
      rating_user INTEGER
    )
  `

  yield* sql`
    CREATE TABLE roms (
      sha1 TEXT PRIMARY KEY,
      game_id INTEGER REFERENCES games(id),
      system TEXT NOT NULL,
      source_path TEXT NOT NULL,
      display_name_override TEXT,
      part TEXT,
      size_bytes INTEGER,
      format TEXT
    )
  `
  yield* sql`CREATE INDEX idx_roms_game_id ON roms(game_id)`
  yield* sql`CREATE INDEX idx_roms_system ON roms(system)`

  yield* sql`
    CREATE TABLE rom_tags (
      sha1 TEXT NOT NULL REFERENCES roms(sha1) ON DELETE CASCADE,
      tag TEXT NOT NULL,
      origin TEXT,
      PRIMARY KEY (sha1, tag)
    )
  `
  yield* sql`CREATE INDEX idx_rom_tags_tag ON rom_tags(tag)`

  yield* sql`
    CREATE TABLE game_tags (
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      tag TEXT NOT NULL,
      origin TEXT,
      PRIMARY KEY (game_id, tag)
    )
  `
  yield* sql`CREATE INDEX idx_game_tags_tag ON game_tags(tag)`
  yield* sql`CREATE INDEX idx_games_system ON games(system)`

  yield* sql`
    CREATE TABLE import_review (
      id INTEGER PRIMARY KEY,
      sha1 TEXT NOT NULL,
      source_path TEXT NOT NULL,
      proposed_system TEXT,
      proposed_tags TEXT,
      discovered_at TEXT
    )
  `
  yield* sql`CREATE INDEX idx_import_review_sha1 ON import_review(sha1)`

  yield* sql`
    CREATE TABLE dats (
      id INTEGER PRIMARY KEY,
      source TEXT,
      system TEXT,
      name TEXT,
      version TEXT,
      file_sha1 TEXT,
      imported_at TEXT
    )
  `
  yield* sql`CREATE INDEX idx_dats_system ON dats(system)`
})
