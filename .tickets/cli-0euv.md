---
id: cli-0euv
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

# GameRepository

Internal Effect Service at `packages/catalog/src/repository/GameRepository.ts`. Single-table write primitive for the `games` table.

## Methods

- `upsert(game: Game): Effect<void, SchemaError | SqlError>` — INSERT ... ON CONFLICT(id) DO UPDATE SET all columns from `excluded`.
- `findById(id: GameId): Effect<Option<Game>, SchemaError | SqlError>`
- `deleteById(id: GameId): Effect<void, SchemaError | SqlError>`

## Design notes

- Pattern exactly after `packages/catalog/src/repository/RomRepository.ts` and `RomRepository.test.ts`. Use `Context.Service` + `Layer.effect` + `SqlSchema.void` / `SqlSchema.findOneOption`.
- `Game` Schema lives at `packages/catalog/src/schema/rows.ts`.
- camelCase ↔ snake_case column transform is already wired into the client — don't duplicate.

## Acceptance Criteria

- Test: `upsert` → `findById` round-trips the row through Schema.
- Test: `upsert` on an existing `id` replaces the row (idempotent).
- Test: `findById` on a missing id returns `Option.none`.
- Test: `deleteById` removes the row.
- Test: Schema rejects malformed input (non-positive id, bad system slug) before hitting SQL.

## Definition of Done

- `moon run catalog:typecheck catalog:test` green.
- `GameRepository` NOT exported from `packages/catalog/src/index.ts`.
- No changes outside `packages/catalog/src/repository/GameRepository.ts` and its test file.

## Blocking

- cli-45ju [open] GameCatalog.persistImport
