---
id: cli-1bs9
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

# ImportReviewRepository

Internal Effect Service at `packages/catalog/src/repository/ImportReviewRepository.ts`. Single-table write primitive for the `import_review` table (VISION §9 — two-bucket model, no `bucket` column; every row has a non-null sha1 per eager-CAS policy).

## Methods

- `insert(row: Omit<ImportReview, "id">): Effect<ImportReview, SchemaError | SqlError>` — inserts and returns the row with the auto-generated `id`.
- `findBySha1(sha1: Sha1): Effect<Option<ImportReview>, SchemaError | SqlError>`
- `findBySourcePath(path: string): Effect<Option<ImportReview>, SchemaError | SqlError>`
- `deleteBySha1(sha1: Sha1): Effect<void, SchemaError | SqlError>`

## Design notes

- Pattern after `packages/catalog/src/repository/RomRepository.ts` and its test at `RomRepository.test.ts` — same `Context.Service` + `Layer.effect` + `SqlSchema` shape.
- `proposedTags: Array(TagString)` is stored as a JSON string in SQLite. Use `Schema.parseJson(Schema.Array(TagString))` in a transformed field so it round-trips. Wire the transform inside the Schema used by `SqlSchema`, NOT in the repo body.
- `discoveredAt` defaults to `new Date().toISOString()` at insert if caller passes nothing — decide via the input Schema (e.g., accept the date as a required field; the caller / flow owns "now", not the repo).
- The `id` column is SQLite autoincrement; insert request Schema must NOT include it. Return the inserted row via SQLite's `RETURNING *` (already supported in `@effect/sql`).

## Acceptance Criteria

- Test: insert returns a row with a positive integer `id` and the submitted fields.
- Test: insert + `findBySha1` round-trips including proposedTags array.
- Test: insert + `findBySourcePath` returns the same row.
- Test: `deleteBySha1` removes the row; subsequent `findBySha1` is `Option.none`.
- Test: Schema rejects malformed input (bad sha1, tag without namespace) before SQL.
- Test: proposedTags with `[]` round-trips to `[]` (empty JSON array case).

## Definition of Done

- `moon run catalog:typecheck catalog:test` green.
- Repository is NOT exported from `packages/catalog/src/index.ts`.
- No changes outside `packages/catalog/src/repository/ImportReviewRepository.ts` and its test file.

## Blocking

- cli-45ju [open] GameCatalog.persistImport (atomic ImportOutcome writes)
