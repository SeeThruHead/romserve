---
id: rom-9t39
status: open
deps: [rom-htoz]
links: []
created: 2026-08-09T20:16:52Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---
# CopyProjection layer + on-disk manifest

ProjectionWriter implementation that copies real files out of the CAS onto removable media. Same interface as SymlinkProjection, very different cost model. VISION §2, §3.5.

## Design

The interface is identical; the staleness problem is not. For symlinks 'is this correct?' is a readlink. For copies the honest answer requires hashing every byte on the card, which is minutes-to-hours and destroys incremental sync.

So the manifest becomes load-bearing rather than a nicety (VISION §3.5 'text manifest on card'). Write a manifest file at the target root: { filename -> {sha1, size, written_at} }. reconcile reads the manifest, diffs against desired, and only falls back to hashing when the manifest is missing or a size mismatch suggests corruption — which is exactly the 'EverDrive card corrupted a year ago' case from §1.

Materialized-only concerns live here and stay invisible to the orchestrator: size budget enforcement, format conversion (cue+bin -> chd), zip-at-export. Never store zipped in the CAS; zip on the way out.

Size budget must be checked BEFORE writing, not discovered at ENOSPC.

## Acceptance Criteria

- Manifest written and re-read; second reconcile is a no-op without hashing anything
- Missing manifest triggers a full rehash rebuild rather than blind overwrite
- Size mismatch against manifest triggers rehash of that file only
- Exceeding size_budget_bytes fails before any bytes are written, with a report of what did not fit
- Removing a game deletes the real file and its manifest entry
- Interrupted copy leaves no half-written file claimed as complete in the manifest (write temp, fsync, rename, then record)

