---
id: rom-osv0
status: closed
deps: []
links: []
created: 2026-08-11T15:18:30Z
type: task
priority: 3
assignee: Shane Keulen
tags: [core]
---

# Orphan blobs from cross-import duplicates

Importing a zip of a game already held writes the archive to the CAS before the catalog rejects it, leaving a blob nothing references.

Within one import this is handled — ImportFlow keeps one outcome per canonical identity before writing. Across imports it is not: the CAS write happens before persistImport, deliberately, so that a failed transaction leaves an idempotent orphan rather than a row pointing at nothing.

Measured: importing a rom and then separately a zip of the same rom leaves 2 blobs and 1 rom row.

## Design

A sweep is the honest answer, not reordering the writes: blobs in the store with no roms row referencing them, deleted on request rather than automatically. That composes with saves, which share the CAS and have their own references.

Do not invert the CAS/DB order to fix this. The current order is what makes a crashed import safe to retry.

## Acceptance Criteria

- A command lists blobs no row references, with their total size
- Deleting them is explicit, never automatic
- A blob referenced by a save is not reported as an orphan

## Notes

**2026-08-15T22:11:52Z**

Closed 2026-08-15 — deferred. These refine paths that already work; the build focus is moving to running RomServe as a server (RPC + watch folder + container + agent-driven matching). Reopen when the server surface is in place.
