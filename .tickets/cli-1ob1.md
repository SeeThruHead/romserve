---
id: cli-1ob1
status: closed
deps: [cli-45ju, cli-sgyf]
links: []
created: 2026-04-18T19:12:58Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [workflows]
---
# ImportFlow orchestrator workflow

Top-level orchestrator at `packages/workflows/src/ImportFlow.ts`. Effect pipeline composing existing Services end-to-end. This is the first `packages/workflows/` file (scaffold the package if needed — pattern after `packages/catalog/`).

## Pipeline

```ts
const importDirectory = (path: string) => Effect.gen(function*() {
  const files      = yield* Scanner.list(path)         // ReadonlyArray<string>
  const hashed     = yield* Hasher.hashAll(files)      // ReadonlyArray<HashedFile>
  const outcomes   = yield* DatMatcher.classify(hashed) // ReadonlyArray<ImportOutcome>
  yield* CasWriter.writeAll(outcomes)                   // every outcome has sha1 (eager CAS)
  yield* GameCatalog.persistImport(outcomes)
}).pipe(sql.withTransaction)
```

Two-bucket model (VISION §3.1): every `ImportOutcome` — Matched OR Unmatched — has a sha1 and goes to CAS. Both land on disk; only the catalog differentiates them.

## Design notes

- Create `packages/workflows/` if it doesn't exist. Minimal scaffold: `package.json`, `tsconfig.json`, `moon.yml`, `src/index.ts`.
- `CasWriter.writeAll` is a new helper (trivial: `Effect.forEach(outcomes, (o) => cas.write({ source: o.sourcePath, expectedSha1: o.sha1 }), { concurrency: 4 })`). Add it to `CasWriter` if not already there — this is in scope for this ticket.
- The `sql.withTransaction` wrap covers only the DB writes. CAS writes happen OUTSIDE the transaction (they're filesystem ops; rollback means deleting blobs, which `persistImport`'s failure must trigger if we want true consistency — but since CAS is content-addressed and idempotent, orphan blobs are harmless; re-running the import reuses them). Document this decision in the file header comment.
- Fixture directory lives at `packages/workflows/test/fixtures/roms/` — small real-looking files (a few bytes each, just need to be hashable). Mix of matched (SHA1s present in a test DAT) and unmatched.

## Acceptance Criteria

- Test: end-to-end on a fixture directory of ~5 mixed files (mix of Matched + Unmatched) → after run:
  - CAS directory contains exactly N blobs (one per unique sha1), sharded correctly.
  - `roms` table has N rows, Matched ones have `game_id` set, Unmatched have `game_id = null`.
  - `import_review` table has one row per Unmatched outcome.
- Test: if `GameCatalog.persistImport` fails (inject via a failing mock layer), DB state is unchanged (transaction rolled back). CAS blobs may exist (that's fine — content-addressed, idempotent).
- Test: re-running on the same directory is a no-op — zero new blobs (skipped), zero new rows (upserts).
- Test: errors propagate through the Effect error channel — no uncaught exceptions; typed errors.

## Definition of Done

- `moon run workflows:typecheck workflows:test` green.
- `ImportFlow` exported from `packages/workflows/src/index.ts`.
- Fixture directory committed with small, deterministic files.
- No changes outside `packages/workflows/`, and (if needed) a `writeAll` helper added to `packages/core/src/cas/CasWriter.ts` — document the core edit in the commit message.

## Blockers

- cli-45ju [open] GameCatalog.persistImport
- cli-sgyf [open] CasWriter service

## Blocking

- cli-r4v2 [open] CLI: flip import to persistent mode
