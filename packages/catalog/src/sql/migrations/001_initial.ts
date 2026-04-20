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
    CREATE TABLE user_library (
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      status TEXT,
      favorited INTEGER,
      added_at TEXT,
      last_played_at TEXT,
      PRIMARY KEY (game_id)
    )
  `

  yield* sql`
    CREATE TABLE smart_collections (
      id INTEGER PRIMARY KEY,
      name TEXT,
      query TEXT,
      parent_id INTEGER REFERENCES smart_collections(id)
    )
  `
  yield* sql`CREATE INDEX idx_smart_collections_parent_id ON smart_collections(parent_id)`

  yield* sql`
    CREATE TABLE targets (
      id INTEGER PRIMARY KEY,
      name TEXT,
      device_type TEXT,
      smart_collection_id INTEGER REFERENCES smart_collections(id),
      size_budget_bytes INTEGER,
      delivery_method TEXT,
      system_weights TEXT,
      genre_weights TEXT
    )
  `
  yield* sql`CREATE INDEX idx_targets_smart_collection_id ON targets(smart_collection_id)`

  yield* sql`
    CREATE TABLE target_systems (
      target_id INTEGER NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
      system TEXT NOT NULL,
      PRIMARY KEY (target_id, system)
    )
  `

  yield* sql`
    CREATE TABLE saves (
      id INTEGER PRIMARY KEY,
      game_id INTEGER REFERENCES games(id),
      device_id INTEGER,
      kind TEXT,
      slot TEXT,
      sha1 TEXT,
      file_created_at TEXT,
      uploaded_at TEXT,
      size_bytes INTEGER
    )
  `
  yield* sql`CREATE INDEX idx_saves_game_id_device_id ON saves(game_id, device_id)`
  yield* sql`CREATE INDEX idx_saves_sha1 ON saves(sha1)`

  yield* sql`
    CREATE TABLE target_profiles (
      id TEXT PRIMARY KEY,
      name TEXT,
      source TEXT,
      document TEXT,
      updated_at TEXT
    )
  `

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
