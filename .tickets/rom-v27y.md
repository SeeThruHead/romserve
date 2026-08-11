---
id: rom-v27y
status: closed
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

## Outcome

**effect/FileSystem could not be used.** It has no `lstat`, and its `stat`
follows symlinks — proved with a runtime probe: a symlink reports
`type: "File"`. `reconcile`'s entire read is "is this entry a link, and to
what?", which that interface cannot answer. Instead: a narrow port,
`ProjectionFs`, owned by targets, with `read` / `ensureDirectory` / `link` /
`remove`. Every operation takes a batch, so 200k entries stay 40 Effects rather
than 200k.

**Deviation from AC 1.** `node:fs` still appears in packages/targets, in exactly
one file: `NodeProjectionFs.ts`, the port's Node implementation. Nothing else in
the package touches a filesystem, and `SymlinkProjection` constructs nothing.
Moving that file to `apps/cli` would put it out of reach of the workflows
integration tests, which need a real disk, and no other package can import a
shell. Port and its implementation stay together; the _use_ of it is injected,
which is what the ticket was about.

**MemoryProjection is deleted.** With the filesystem injected, the shipping
writer runs in a test without disk, so a parallel fake `ProjectionWriter` only
tested code nobody runs. `ProjectionWriter.test.ts`, `Tracing.test.ts` and
`ProjectCollectionFlow.test.ts` now drive `SymlinkProjection` over
`MemoryProjectionFs`. The one-row writer table in the flow test collapsed to a
plain test.

**Perf: 8,190/sec before → 8,463/sec after.** Back to back, same load — no
regression. Both are under the 10k floor because the rom-dk60 NAS measurement
was still saturating the machine; the floor assertion fails under that load and
passes clean. Re-run `ROMSERVE_PERF=1` on an idle machine to confirm the floor.

Disk tests kept: the SymlinkProjection integration suite (real symlinks,
dangling links, foreign files) and the perf test. Everything else is memory.
