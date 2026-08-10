---
id: rom-28i3
status: closed
deps: []
links: []
created: 2026-08-09T20:17:41Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [collections]
---

# SmartCollectionEngine: query resolution

Resolve a query into a concrete, ordered game list. `packages/collections` is currently a stub. VISION §2.

## Design notes

**One kind of query.** There is no capability query, no taste query, no size query — those are usage patterns, not types. A filter on `system` is the same operation as a filter on `rating`. The engine has no concept of a device and no system-capability registry; `system` is just a column on `roms`.

**Composition is the primitive.** A query's candidate pool is either the store or another collection (`source_id`). Arbitrary nesting depth — the earlier two-level cap is gone, since once composition exists any cap is arbitrary. Cycle detection is required; a cycle must fail with a typed error naming the loop, not hang.

Set operations fall out of composition and must be supported, because partitioning depends on them: `not in <collection>` is what makes "split 512GB across two 256GB cards" work without a dedicated feature.

**Resolution is a pure function.** Same inputs, same output, always. Randomized selection ("15 games, favorites pinned, different every time") takes the **seed as an input** — rotation means changing a parameter, never impurity. The seed is persisted on the collection so an interrupted sync does not reshuffle on retry.

**Load once, select in memory.** 200k rows of `(sha1, title, system, size)` is roughly 40MB. Per-game queries are the wrong shape; pull the candidate set once and do selection in memory. SQLite is not the bottleneck.

The engine returns games. It never learns what a symlink is, what a path is, or what materialization means.

## Acceptance Criteria

- Resolve a definition to a deterministic, ordered game list
- Same seed → identical output; different seed → different output; both stable under repeat runs
- Composition: a collection sourced from another collection resolves against that parent's output, not the store
- Arbitrary nesting depth works; a cycle fails with a typed error naming the participating ids
- `not in <collection>` supported — test the two-card partition case explicitly, asserting the two results are disjoint and their union is the parent
- Filters compose: system + tag + rating + library status
- top-N per system works across a multi-system collection
- Property test: resolving twice with an unchanged library and fixed seed yields identical output

## Decisions taken during implementation

- **The engine does not query `roms`/`games` directly.** Domains may not reach
  into another domain's tables (VISION §5, enforced by `eslint-plugin-boundaries`),
  and `collections` cannot import `@romserve/catalog`. So the engine declares a
  `CandidateSource` port — `all() => Effect<ReadonlyArray<Candidate>>` — and the
  orchestrator (`rom-xtlh`) provides the catalog-backed implementation. This also
  matches the ticket's "load once, select in memory": the port hands over the
  whole candidate set once.
- **Seeded shuffle uses mulberry32**, a 4-line integer PRNG, rather than a
  dependency. Deterministic per seed and stable across platforms.
