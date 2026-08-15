---
id: rom-mgnd
status: closed
deps: []
links: []
created: 2026-08-11T16:01:19Z
type: task
priority: 2
assignee: Shane Keulen
tags: [collections]
---

# Weighted composition: systemWeights and genreWeights

systemWeights and genreWeights are columns on a collection that nothing reads. A card meant to be 60% snes and 40% genesis comes out in whatever order rating-then-sha1 produced.

Split out of rom-qjc3 so the size budget could land on its own.

## Design

A weighted interleave over the sorted pool, before any budget is applied: draw from each system's queue in proportion to its weight until the pool is exhausted. Deterministic for a fixed seed, since the pool is already sorted deterministically.

Genre weights need a genre, which today only exists as tags. Either derive from tag prefixes or defer until games carry genres properly — say which when doing it.

## Acceptance Criteria

- Raising a system's weight measurably increases its share of the result
- Deterministic for a fixed library and seed
- A weight of zero excludes a system without erroring
- Weights compose with Fit: weighting decides order, the budget decides depth

## Notes

**2026-08-15T22:11:52Z**

Closed 2026-08-15 — deferred. These refine paths that already work; the build focus is moving to running RomServe as a server (RPC + watch folder + container + agent-driven matching). Reopen when the server surface is in place.
