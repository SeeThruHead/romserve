---
id: rom-v27y
status: in_progress
deps: []
links: []
created: 2026-08-11T03:24:59Z
type: task
priority: 1
assignee: Shane Keulen
tags: [targets]
---

# Projections take FileSystem instead of doing IO

SymlinkProjection calls node:fs directly (readdirSync, symlinkSync, rmSync, mkdirSync, statSync, existsSync). A projection should have IO injected, not perform it.

## Design

Use effect/FileSystem — it is in core, no port to invent — with BunFileSystem from @effect/platform-bun supplied by the shell. FileSystem already offers exists, makeDirectory, readDirectory, remove, stat, symlink, writeFileString.

Consequences worth having:

- SymlinkProjection becomes testable without a temp directory. Keep exactly one real-disk integration test; the rest run against an in-memory or stub FileSystem.
- The shell supplies BunFileSystem, consistent with the rule that a module requires platform and never constructs it.
- MemoryProjection may be able to disappear, since a stubbed FileSystem gives the same isolation more honestly. Decide during the work and record which.

Watch the inner loop: FileSystem operations are Effects, and 200k of them must not become 200k fibers. Keep the batching from rom-htoz — chunk, and use Effect.forEach with concurrency inside a chunk rather than per-file fibers all the way down. If the perf test (ROMSERVE_PERF=1) regresses badly, say so in the ticket rather than quietly accepting it.

## Acceptance Criteria

- No node:fs import remains in packages/targets
- FileSystem is required, never constructed, inside the package
- Most SymlinkProjection tests run without touching disk; one integration test still writes real symlinks
- ROMSERVE_PERF=1 perf test still passes, and the ticket records the before/after rate


## Perf measurement conditions

The before/after numbers must be taken back to back under the same load. The
first baseline attempt ran while the rom-dk60 measurement was saturating CPU and
SMB, and came out at ~8,200 links/sec against the 10k floor — contaminated, not
a real regression. Re-baseline immediately before comparing.
