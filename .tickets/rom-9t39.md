---
id: rom-9t39
status: closed
deps: [rom-htoz, rom-0vrq, rom-v27y]
links: []
created: 2026-08-09T20:16:52Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---

# CopyProjection: staging tree plus rsync

A materialized target is the virtual projection, copied. Build the named tree, then let `rsync` move it. VISION §2.

## Design

```
build staging tree (the existing projection writer)
  → rsync -aL --delete --modify-window=2 staging/ target/
```

**The staging tree is not scaffolding — it is how the rename is expressed.** Our source is a CAS blob at `store/ab/abcdef…`; the destination needs `snes/Chrono Trigger.sfc`. `rsync` has no per-file rename: `--files-from` preserves relative paths, verified — a blob listed that way lands at `dest/store/ab/abcdef…`, not under its projected name. So the source handed to rsync must already carry the right names, which is exactly what the projection writer produces. It costs ~1.3s per 200k entries and no disk space.

Use **hard links** when the staging directory shares a filesystem with the CAS (rsync then needs no `-L`, and the entries are ordinary files); symlinks plus `-L` otherwise.

## What this deletes from the original design

- **The manifest.** It existed to detect staleness without rehashing the card. `rsync` compares size and mtime, which is the same trick, already written and far better tested.
- **Ordinal persistence.** Resolution is a pure function of `(library, collection, seed)`, so a game lands in the same numbered folder every run with nothing remembered. Adding an earlier-sorting game shifts the rest and the copy rewrites most of the card — that is churn, not incorrectness, and not worth state until measured.
- **Per-file copy logic**, resume, and progress reporting. All rsync's.

## Two flags that matter

- `--modify-window=2` — every SD card in the fleet is FAT32, which stores mtimes at 2-second granularity. Without this, rsync sees every file as changed and re-copies the whole card on every run.
- `--delete` is destructive against a wrong path. Guard it: refuse unless the target is a directory we projected into, ideally verified by a marker file we drop there.

## Still ours, not rsync's

- Format conversion (`cue+bin → chd`, zip-at-export) — happens while building the staging tree.
- Size budgets — a query concern, resolved before anything is written.
- Sidecar files (`gamelist.xml`, GDEMU menu index) — generated into the staging tree.

## Acceptance Criteria

- A materialized projection produces real files under the projected names on the target
- A second run copies nothing (proven with a FAT32-granularity mtime, i.e. `--modify-window` actually applied)
- Removing a game from the collection removes the file from the target
- A missing or non-projection target refuses rather than deleting
- Same test body passes for virtual and materialized, changing only the Layer — the abstraction proof from rom-xtlh still holds

## Composition (decided with the user)

`RsyncProjection` is a `ProjectionWriter` implementation supplied as a Layer, so
it slots into the existing interface and the orchestrator does not change.

It performs **no IO of its own**. It composes two injected services:

- `Rsync` (rom-0vrq) — wraps the binary, knows nothing about projections
- `FileSystem` (rom-v27y) — builds the staging tree

Keeping `Rsync` separate means saves or anything else can use it later without
dragging projection concepts along.

## Outcome

`RsyncProjection` is a `ProjectionWriter` supplied as a Layer over `ProjectionFs`
and `Rsync`. It does no IO of its own. The orchestrator did not change.

**Symlinks plus `-L`, never hard links.** The ticket offered hard links when the
staging tree shares a filesystem with the CAS. It buys nothing: the destination
is by definition a different filesystem — that is what materializing means — so
rsync copies the bytes either way. Hard links would only save the `-L` flag, at
the cost of a same-device check and a second staging strategy.

**Staging is reconciled, not rebuilt.** It is the same `writeLinks` that
`SymlinkProjection` uses, pointed at `stagingRoot`, so a second run rewrites only
the links that changed.

**The `--delete` guard is a marker file.** `.romserve-projection` is written into
every target; a non-empty folder without one is refused with reason
`not-a-projection` (added to `ProjectionFailure`). The marker is `--exclude`d
rather than staged, which protects it from `--delete` and keeps it out of the
transferred count — staging it instead made `created` off by one.

`Rsync` gained an `exclude` option for that, which is generic: excluded names are
neither copied nor deleted.

**The report maps to what moved**, not what was asked: `created` is rsync's files
transferred, `removed` its files deleted, `unchanged` the remainder.

**A blob missing from the store fails the whole run.** `rsync -L` cannot
dereference a link with nothing behind it and exits 23; that becomes a
`ProjectionFailure`. The virtual projection deliberately leaves a dangling link
instead — visible absence. Materialized has no equivalent, and a silently
skipped game would be worse.

**Abstraction proof:** `ProjectCollectionFlow.test.ts` runs the same two bodies
through `describe.each` over virtual and materialized, changing only the Layer.
