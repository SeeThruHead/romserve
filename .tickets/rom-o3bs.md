---
id: rom-o3bs
status: closed
deps: []
links: []
created: 2026-08-10T07:28:03Z
type: task
priority: 0
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---

# Eliminate every imperative loop

This is a functional codebase. Remove all 27 for loops across packages and apps. for...of and for...in count — the rule is not merely about for(;;).

## Design

Replacements by shape:

- Accumulators -> reduce / flatMap / Array.from. partitionCollisions, fitToBudget, chunk, both prune passes, both projection write loops. chunk is the clearest case: Array.from({ length: Math.ceil(n / size) }, (_, i) => items.slice(i * size, i * size + size)).
- Effectful sequences -> Effect.forEach / Effect.reduce. SmartCollectionEngine's excluded-collections and operators loops both yield*, so array methods will not do.
- Recursive directory walks -> flatMap for pure recursion; Effect.forEach with bounded concurrency where IO is involved (readExisting in SymlinkProjection, walk in catalog.ts, walkFiles in apps/cli).
- Fisher-Yates shuffle in SmartCollectionEngine -> decorate with a seeded key, sort, undecorate. Must remain deterministic per seed; the existing seed tests are the guard.
- hasher.ts byte and table loops -> array methods or a Stream. No imperative exception is being granted here.

Bounded concurrency on the IO walks is also the correct fix for the fd-exhaustion concern that was previously used to justify suppressing no-await-in-loop. Delete those suppressions — do not preserve them.

Do NOT reach for a loop on performance grounds. Array.prototype.forEach is a plain method call costing tens of nanoseconds per item, which is noise against real work (a symlinkat syscall is ~6,500ns). Fiber overhead is a genuine concern at 200k items; loop syntax is not. Those are different things.

## Acceptance Criteria

- Zero ForStatement / ForOfStatement / ForInStatement in packages/_/src and apps/_/src, tests included
- All oxlint-disable comments for no-await-in-loop removed
- IO walks use bounded concurrency rather than sequential awaits
- Seeded shuffle still deterministic: existing same-seed/different-seed tests pass unchanged
- Symlink perf test (ROMSERVE_PERF=1) still clears its 10k/sec floor
- Full suite green

## Decisions and findings

- **Zero `for` / `for...of` / `for...in` remain** in `packages/*/src` and
  `apps/*/src`, tests included. All `oxlint-disable` comments for
  `no-await-in-loop` are gone — the two recursive directory walks became
  `Effect.forEach` with `concurrency: 8`, which is the correct answer to the
  fd-exhaustion concern that was previously used to justify serializing.
- **Fisher-Yates became decorate-sort-undecorate** (`map` to `{item, key}` with
  a seeded key, `toSorted`, `map` back). The existing same-seed / different-seed
  determinism tests pass unchanged, which is the guard that mattered.
- **`crc32Update` is now `chunk.reduce(...)`** over the typed array — no
  exception was taken for the hot byte loop. CRC tests pass unchanged.
- **`while` loops remain in `packages/core/src/dat/parse-cmp.ts`** — a
  hand-written tokenizer. Out of scope for this ticket, whose acceptance is
  `ForStatement`/`ForOfStatement`/`ForInStatement`. Converting a tokenizer means
  recursive descent or a parser combinator, which is its own piece of work with
  its own stack-depth question on large DAT files. Flagged, not silently
  ignored.
- **Fixed a pre-existing flaky test** in `apps/cli`. `re-running is idempotent`
  compared the SQLite file **byte for byte**, which asserts SQLite's file-format
  stability rather than our idempotency, and failed roughly one run in two under
  parallel suite load. Confirmed pre-existing by stashing this ticket's work and
  reproducing on the baseline. It now compares every row of every table, which
  is a stronger assertion — it would catch a duplicated row that a byte compare
  could mask — and is deterministic across 3 consecutive full-suite runs.
