---
id: cli-45ju
status: closed
deps: [cli-kwb2, cli-0euv, cli-vhxs, cli-yhzy, cli-1bs9]
links: []
created: 2026-04-18T19:12:58Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, service]
---

# GameCatalog.persistImport (atomic ImportOutcome writes)

Public Effect Service at `packages/catalog/src/GameCatalog.ts`. The aggregate layer that composes the per-table repos into a single atomic write per batch. This is the FIRST file exported from `packages/catalog/src/index.ts` (repos are internal; `GameCatalog` is the public seam).

## Method

```ts
persistImport(outcomes: readonly ImportOutcome[]): Effect<void, SchemaError | SqlError>
```

The entire batch runs inside `sql.withTransaction` — all-or-nothing. On any failure, every write rolls back.

## Writes per variant (two-bucket ImportOutcome — see VISION §3.1 / §4.2)

- **Matched**: `roms.upsert` with `game_id` set → `rom_tags.insertMany` (dedupe by PK). No game-row write here — Matched implies the game already exists in `games` (created by a prior metadata ingest or DAT import, out of scope for this ticket).
- **Unmatched**: `roms.upsert` with `game_id = null` → `import_review.insert` with `{sha1, sourcePath, proposedSystem, proposedTags}`. Every Unmatched row has a sha1 (eager CAS) and every Unmatched row produces an `import_review` entry, whether `proposedSystem`/`proposedTags` are empty or not.

## Invariant

For every `sourcePath` after `persistImport` completes, exactly one of:

- `roms.game_id IS NOT NULL` (Matched)
- an `import_review` row exists with that `sha1` (Unmatched)

Never both. Never neither. This is the property test.

## Design notes

- Build the service with `Context.Service` + `Layer.effect` (pattern after `RomRepository`). Dependencies in the layer: `SqlClient` + all five repo services.
- Use `sql.withTransaction(Effect.forEach(outcomes, writeOne))` to get per-batch atomicity.
- Dispatch on `outcome._tag` with `Match.type<ImportOutcome>()` (Effect's Match module) — not an `if/else` chain. Leverages the discriminated union.
- Rom writes for both variants use `RomRepository.upsert` → same code path, different `gameId` (`null` for Unmatched).

## Acceptance Criteria

- Test: Matched outcome writes `roms` row with `game_id` set + `rom_tags` rows.
- Test: Unmatched outcome writes `roms` row with `game_id = null` + `import_review` row.
- Test: failure mid-batch rolls back every row (inject a SQL error on the 3rd of 5 outcomes via a failing `RomRepository.upsert` mock → assert zero rows in `roms`, zero rows in `import_review`, zero rows in `rom_tags`).
- Test: calling `persistImport` twice with the same outcomes is a no-op on the 2nd call (idempotent — sha1 PK on roms, unique sourcePath on import_review if present, dedup tags by PK).
- Property test (`@fast-check/vitest`): for any valid `ImportOutcome[]`, post-state satisfies the invariant above per source_path.

## Definition of Done

- `moon run catalog:typecheck catalog:test` green.
- `GameCatalog` exported from `packages/catalog/src/index.ts`; repos NOT exported.
- No changes outside `packages/catalog/src/GameCatalog.ts`, `packages/catalog/src/index.ts`, and the GameCatalog test file.

## Blockers

- cli-0euv [open] GameRepository
- cli-vhxs [open] RomTagRepository
- cli-yhzy [open] GameTagRepository
- cli-1bs9 [open] ImportReviewRepository

## Blocking

- cli-1ob1 [open] ImportFlow orchestrator workflow
