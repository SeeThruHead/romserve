---
id: cli-sgyf
status: closed
deps: []
links: []
created: 2026-04-18T19:12:58Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [core, cas]
---

# CasWriter service (copy-then-verify, sharded)

Public Effect Service at `packages/core/src/cas/CasWriter.ts`. Writes a blob into `STORE_ROOT/<first-2-of-sha1>/<full-sha1>` with a copy-then-verify algorithm. Exported from `packages/core/src/index.ts`.

## Method

```ts
write(input: { source: string; expectedSha1: Sha1 }): Effect<{ path: string; skipped: boolean }, CasVerifyError | CasIoError>
```

## Algorithm

1. Compute target path: `STORE_ROOT/${sha1.slice(0,2)}/${sha1}`.
2. If target exists already: return `{ path, skipped: true }` (idempotent; no IO beyond `fs.access`).
3. Ensure shard dir exists (`mkdir -p`).
4. Create a temp file in the same shard dir (same filesystem → rename is atomic): e.g. `<target>.tmp.<pid>.<random>`.
5. Stream-copy source → temp, incrementally hashing with SHA1.
6. Compare computed SHA1 against `expectedSha1`:
   - Match: `fs.rename(temp, target)` → atomic publish. Return `{ path, skipped: false }`.
   - Mismatch: `fs.unlink(temp)`, fail with `CasVerifyError({ expected, actual })`. Target is NEVER created.
7. Any filesystem/read error is wrapped as `CasIoError` with context.

## Design notes

- Use `effect/platform/FileSystem` (or Bun-native `Bun.file`/`Bun.write` wrapped in Effect) — match whatever the existing Hasher (`packages/core/src/hashing`) uses for consistency. Check `packages/core/src/hash/` for the streaming hash setup and reuse it.
- Source file is NOT mutated or deleted — copy-not-move (VISION §3.1).
- Config: accept `storeRoot: string` via the layer constructor (e.g., `CasWriter.layer({ storeRoot })`). The `:memory:` / `tmp` variant used in tests is a real tempdir (`os.tmpdir() + uuid`), not a virtual FS.
- Concurrency safety comes from: (a) unique temp-file name per writer, (b) `rename` being atomic within a filesystem, (c) target-exists check being advisory — two racing writers both doing rename is still safe because both produce the same bytes; whichever wins, the result is correct.
- Typed errors — define `CasVerifyError` and `CasIoError` as `Data.TaggedError` classes in the same file.

## Acceptance Criteria

- Test: `write` a known-SHA1 blob (precomputed fixture bytes) → file exists at `store/ab/abc...` with matching bytes and matching SHA1.
- Test: `write` is idempotent — calling twice with the same `expectedSha1` makes the 2nd call skip (`skipped: true`).
- Test: source bytes whose SHA1 does NOT match `expectedSha1` → `CasVerifyError`, temp file is gone, target does NOT exist.
- Test: two concurrent `write` calls for the same SHA1 → exactly one target file, no partial/stray files in the shard dir, both Effects succeed.
- Test: missing source file → `CasIoError`, nothing created.
- Test: shard dir is created when absent.

## Definition of Done

- `moon run core:typecheck core:test` green.
- `CasWriter` + `CasVerifyError` + `CasIoError` exported from `packages/core/src/index.ts`.
- Tests use a real tempdir (`os.tmpdir()`) and clean up after themselves (via `Effect.acquireRelease` or a vitest `afterEach`).
- No changes outside `packages/core/src/cas/`, `packages/core/src/index.ts`, and the test file.

## Blocking

- cli-1ob1 [open] ImportFlow orchestrator workflow
