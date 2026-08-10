---
id: cli-yhzy
status: closed
deps: [cli-u4vh, cli-16x6]
links: []
created: 2026-04-18T19:12:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, repository]
---

# GameTagRepository

Internal Effect Service at `packages/catalog/src/repository/GameTagRepository.ts`. Single-table write primitive for the `game_tags` table (composite PK `(game_id, tag)` with `ON DELETE CASCADE` from `games.id`).

## Methods

- `insertMany(tags: readonly GameTag[]): Effect<void, SchemaError | SqlError>` — INSERT OR IGNORE.
- `findByGameId(gameId: GameId): Effect<ReadonlyArray<GameTag>, SchemaError | SqlError>`
- `deleteByGameId(gameId: GameId): Effect<void, SchemaError | SqlError>`

## Design notes

- Identical shape to `RomTagRepository` (cli-vhxs) — copy+adapt after it lands. Pattern after `packages/catalog/src/repository/RomRepository.ts`.
- Guard against empty input array in `insertMany`.

## Acceptance Criteria

- Test: `insertMany` + `findByGameId` round-trips the set (order-insensitive).
- Test: inserting duplicate `(game_id, tag)` pairs is a no-op.
- Test: `deleteByGameId` clears all tags for that game and leaves others untouched.
- Test: `insertMany([])` is a no-op.
- Test: Schema rejects malformed tags.

## Definition of Done

- `moon run catalog:typecheck catalog:test` green.
- `GameTagRepository` NOT exported from `packages/catalog/src/index.ts`.
- No changes outside `packages/catalog/src/repository/GameTagRepository.ts` and its test file.

## Blocking

- cli-45ju [open] GameCatalog.persistImport
