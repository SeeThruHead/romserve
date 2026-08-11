---
id: rom-7dqm
status: open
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
