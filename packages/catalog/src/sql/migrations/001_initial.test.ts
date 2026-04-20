import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import * as CatalogSql from "../client.ts"
import * as CatalogMigrator from "../migrator.ts"

const TestLayer = CatalogMigrator.layer.pipe(Layer.provideMerge(CatalogSql.memory))

const expectedTables: Record<string, ReadonlyArray<string>> = {
  games: ["id", "title", "system", "year", "rating_igdb", "rating_moby", "rating_user"],
  roms: [
    "sha1",
    "game_id",
    "system",
    "source_path",
    "display_name_override",
    "part",
    "size_bytes",
    "format",
  ],
  rom_tags: ["sha1", "tag", "origin"],
  game_tags: ["game_id", "tag", "origin"],
  import_review: [
    "id",
    "sha1",
    "source_path",
    "proposed_system",
    "proposed_tags",
    "discovered_at",
  ],
  user_library: ["game_id", "status", "favorited", "added_at", "last_played_at"],
  smart_collections: ["id", "name", "query", "parent_id"],
  targets: [
    "id",
    "name",
    "device_type",
    "smart_collection_id",
    "size_budget_bytes",
    "delivery_method",
    "system_weights",
    "genre_weights",
  ],
  target_systems: ["target_id", "system"],
  saves: [
    "id",
    "game_id",
    "device_id",
    "kind",
    "slot",
    "sha1",
    "file_created_at",
    "uploaded_at",
    "size_bytes",
  ],
  target_profiles: ["id", "name", "source", "document", "updated_at"],
  dats: ["id", "source", "system", "name", "version", "file_sha1", "imported_at"],
}

describe("001_initial migration", () => {
  test.each(Object.entries(expectedTables))(
    "%s has the expected columns",
    async (table, expectedColumns) => {
      const rows = await Effect.runPromise(
        Effect.gen(function*() {
          const sql = yield* Client.SqlClient
          return yield* sql<{ name: string }>`
            SELECT name FROM pragma_table_info(${table}) ORDER BY cid
          `
        }).pipe(Effect.provide(TestLayer)),
      )
      expect(rows.map((r) => r.name)).toEqual(expectedColumns)
    },
  )

  test("foreign keys are enforced: inserting a rom with a missing game_id is rejected", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        yield* sql`
          INSERT INTO roms (sha1, game_id, system, source_path)
          VALUES (${"a".repeat(40)}, 99999, 'snes', '/roms/nope.sfc')
        `
      }).pipe(Effect.provide(TestLayer)),
    )

    expect(exit._tag).toBe("Failure")
  })

  test("FK cascade: deleting a game removes its game_tags rows", async () => {
    const remaining = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        yield* sql`INSERT INTO games (id, title, system) VALUES (1, 'Zelda', 'snes')`
        yield* sql`INSERT INTO game_tags (game_id, tag, origin) VALUES (1, 'genre:action', 'dat')`
        yield* sql`DELETE FROM games WHERE id = 1`
        return yield* sql<{ count: number }>`SELECT COUNT(*) as count FROM game_tags`
      }).pipe(Effect.provide(TestLayer)),
    )

    expect(remaining).toEqual([{ count: 0 }])
  })

  test("expected indexes exist", async () => {
    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql<{ name: string }>`
          SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'
          ORDER BY name
        `
      }).pipe(Effect.provide(TestLayer)),
    )

    expect(rows.map((r) => r.name)).toEqual([
      "idx_dats_system",
      "idx_game_tags_tag",
      "idx_games_system",
      "idx_import_review_sha1",
      "idx_rom_tags_tag",
      "idx_roms_game_id",
      "idx_roms_system",
      "idx_saves_game_id_device_id",
      "idx_saves_sha1",
      "idx_smart_collections_parent_id",
      "idx_targets_smart_collection_id",
    ])
  })
})
