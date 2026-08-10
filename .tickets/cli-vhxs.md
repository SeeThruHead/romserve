---
id: cli-vhxs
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

# RomTagRepository

Internal Effect Service at `packages/catalog/src/repository/RomTagRepository.ts`. Single-table write primitive for the `rom_tags` table (composite PK `(sha1, tag)` with `ON DELETE CASCADE` from `roms.sha1`).

## Methods

- `insertMany(tags: readonly RomTag[]): Effect<void, SchemaError | SqlError>` — INSERT OR IGNORE (PK duplicates are no-ops; use SQLite's `INSERT ... ON CONFLICT DO NOTHING`).
- `findBySha1(sha1: Sha1): Effect<ReadonlyArray<RomTag>, SchemaError | SqlError>`
- `deleteBySha1(sha1: Sha1): Effect<void, SchemaError | SqlError>`

## Design notes

- Pattern after `packages/catalog/src/repository/RomRepository.ts`. Use `SqlSchema.findAll` for `findBySha1` (returns an array), `SqlSchema.void` for writes.
- `insertMany` with an empty array must be a no-op (don't emit a malformed INSERT) — guard explicitly.
- Tag Schema (`TagString` in `primitives.ts`) enforces the `namespace:value` pattern; malformed tags fail pre-SQL.

## Acceptance Criteria

- Test: `insertMany` + `findBySha1` round-trips the set (assert set equality; order-insensitive).
- Test: inserting duplicate `(sha1, tag)` pairs is a no-op (no error, no duplicate row).
- Test: `deleteBySha1` clears all tags for that rom and leaves others untouched.
- Test: `insertMany([])` is a no-op (no SQL emitted; no error).
- Test: Schema rejects a tag without a namespace (e.g., `"region"` without a colon).

## Definition of Done

- `moon run catalog:typecheck catalog:test` green.
- `RomTagRepository` NOT exported from `packages/catalog/src/index.ts`.
- No changes outside `packages/catalog/src/repository/RomTagRepository.ts` and its test file.

## Blocking

- cli-45ju [open] GameCatalog.persistImport
