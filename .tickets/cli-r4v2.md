---
id: cli-r4v2
status: closed
deps: [cli-1ob1]
links: []
created: 2026-04-18T19:12:58Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [cli]
---

# CLI: flip import to persistent mode

`apps/cli`: the `import` subcommand now runs `ImportFlow` and writes to CAS + catalog. The `--dry-run` flag preserves current behavior (hash + match + print, no writes). Help text updated.

## Design notes

- Start by reading `apps/cli/src/` to find the existing `import` command implementation (from cli-rom-uj9o / rom-tbw4 — the dry-run importer).
- Today the command calls Scanner/Hasher/DatMatcher and prints outcomes. The change: when not `--dry-run`, compose the full `ImportFlow` layer stack (`CasWriter.Default({ storeRoot })`, `CatalogSql.layer({ filename })`, `CatalogMigrator.layer`, all five repos' `Default` layers, `GameCatalog.Default`) and invoke `ImportFlow.importDirectory(path)`.
- `--dry-run` keeps the current code path intact — no CAS write, no DB layer provided.
- Config: `--store-root` flag (default: `~/.romserve/store`) and `--db` flag (default: `~/.romserve/catalog.db`). Create parent dirs if missing.
- The migrator runs automatically as part of layer construction — no separate "init" step.

## Acceptance Criteria

- Test (integration, real filesystem + real sqlite file in tempdir): `romserve import <fixture-dir>` produces:
  - CAS blobs at `<store-root>/<shard>/<sha1>` for every Matched + Unmatched outcome.
  - `roms` rows matching the outcomes.
  - `import_review` rows for every Unmatched outcome.
- Test: `romserve import --dry-run <fixture-dir>`:
  - No files created under `<store-root>`.
  - No rows in DB (DB file may or may not exist — doesn't matter).
  - Output to stdout summarizes what WOULD be written.
- Test: running import twice on the same dir produces identical state (byte-for-byte DB + identical CAS listing).
- Test: if `ImportFlow` fails mid-run (inject via env flag or a bad fixture), DB rolled back, orphan CAS blobs are acceptable (content-addressed).
- Help text (`romserve import --help`) includes `--dry-run`, `--store-root`, `--db` with descriptions.

## Definition of Done

- `moon run cli:typecheck cli:test` green.
- Manual smoke: running `romserve import <fixture-dir>` against a real folder of ROMs populates both `<store-root>` and `<db>`. This is the milestone.
- No changes outside `apps/cli/`.

## Blockers

- cli-1ob1 [open] ImportFlow orchestrator workflow
