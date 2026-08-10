---
id: rom-xayy
status: closed
deps: [rom-htoz]
links: []
created: 2026-08-09T20:16:52Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---

# SymlinkProjection layer (virtual targets)

ProjectionWriter implementation that writes per-file symlinks into the CAS. The fast path. VISION §2.

## Design

Per-file links only — never per-folder. The CAS is hash-sharded so there is no per-system directory to link at, and a collection is a subset anyway.

Link name comes from the profile's filenameTemplate; link target is the CAS blob path for the sha1. Because a blob has no name, the link name IS the filename: renaming a game relinks one entry and moves zero bytes.

reconcile: readdir the target path, readlink each entry (microseconds), set-diff against desired. Create missing, unlink stale, leave the rest untouched. This is the 1000x optimization — a rerun after adding 10 games must touch 10 links, not 200,000.

Inner loop is a plain for-loop inside a single Effect.sync per chunk. No per-file fiber, no per-file error channel.

Measured baseline on Linux: ~155k symlinks/sec (200k in 1.3s). A full rebuild of a 200k projection should stay in that range; an incremental no-op reconcile should be dominated by readdir.

## Acceptance Criteria

- reconcile on an empty dir creates every link
- reconcile run twice: second run reports all unchanged, zero syscall writes
- Removing a game from desired unlinks exactly that entry
- Renaming a game unlinks the old name and creates the new one; blob untouched
- Stale entries not in desired are removed
- Perf test (tagged, not in default run): 200k links under 5s on Linux
- Never follows or clobbers a real file it did not create — a regular file where a link is expected is reported in failed[], not overwritten
