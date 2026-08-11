---
id: rom-7dqm
status: closed
deps: [rom-mc86]
links: []
created: 2026-08-11T03:25:21Z
type: task
priority: 1
assignee: Shane Keulen
tags: [cli]
---

# romserve project <collection> --dry-run

The command that answers 'what does this query actually produce' without moving bytes. The fastest way to iterate on a query.

## Design

romserve project <collection-id> [--dry-run]

Resolves the collection, plans the projection, and prints the file tree that would exist — grouped by folder, with a count and total size per system and a grand total. Dry run writes nothing at all.

Also print what did not make it: skipped games with the reason (format not allowed, conversion declined) and any rendered-name collisions with both titles. Those are the interesting output when a query is wrong, and they are already returned by planProjection.

Without --dry-run it runs the projection for real through whichever ProjectionWriter the collection's materialization selects.

Since there is no UI yet, the CLI also needs a way to create a collection to project. Add romserve collection create/list/show taking the query and layout as JSON, or a --from-file flag. Keep it crude; it exists so a query can be pointed at a folder and iterated on.

## Acceptance Criteria

- project --dry-run prints the tree, per-system totals, skips and collisions, and writes nothing
- project without --dry-run produces a real projection
- collection create/list/show is enough to make a collection and project it without touching SQLite by hand
- Exercised end to end in a test against a fixture library

## End-to-end testing without filling this disk (user, overnight)

A small subset can be imported with the **CAS on the NAS** and **SQLite local**.
That gives a real projection over real ROMs without copying 88GB onto the Mac,
and it exercises the write path that the dry-run measurement deliberately skips.

Pick a genuinely small query — one system, or a top-N — and keep the store root
under `/Volumes/sync/...`, database under `/private/tmp`.

## Outcome

`romserve project <id> [--dry-run]` and `romserve collection create|list|show`.

`previewCollection` in workflows is `projectCollection` minus the writing, and it
**requires no ProjectionWriter at all** — answering "what would this query
produce" must not need a card plugged in. The renderer groups by folder with a
per-folder count and size, a grand total, then skips and collisions, which are
the interesting output when a query is wrong.

Without `--dry-run`, the writer is chosen from the collection's own
`materialization`: virtual gets `SymlinkProjection`, materialized gets
`RsyncProjection`. That choice lives in the shell because it is a Layer choice;
nothing downstream branches on it.

`collection create` reads the same JSON the database stores. Crude on purpose.

The CLI migrator now carries `collectionsMigrations` as well as
`catalogMigrations` — the collections tables were never being created outside
tests.

### Exercised end to end against the real library

pcengine, 95 files, 37MB, imported into a scratch store under `/private/tmp`
(nothing written to the NAS, nothing left in `~/.romserve`):

- `project 1 --dry-run` printed the 10 planned files under `pcengine/` and wrote
  nothing
- `project 1` materialized them: 10 real `.pce` files, 3.9MB, correct names
- a rerun reported `0 written, 10 unchanged` — `--modify-window` holding
- narrowing the query to top-5 reported `5 removed` and left 5 files
- pointing the same collection at a folder of someone else's files refused with
  `not-a-projection` and the file survived

### Two bugs this turned up, both filed

- **rom-cuah (priority 0)**: DAT header names are not SystemSlugs, so the
  persistent import writes **no roms rows at all** for the real library. The
  pcengine import wrote 0 roms and 95 import_review rows even though 94 of 95
  files were identified. Everything above only worked because a scratch DAT with
  its header rewritten to `pcengine` was used. This makes the entire read path
  dead against real data.
- **rom-kvn7**: every rom has `size_bytes` 0, so the dry run prints `0 B` for a
  3.9MB collection and the `Fit` budget is a no-op.
