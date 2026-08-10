---
id: rom-qjc3
status: open
deps: [rom-28i3]
links: []
created: 2026-08-09T20:17:09Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-5pf8
tags: [collections]
---

# Weighting + fit(bytes) query operator

Weighted selection that fits a result set into a fixed byte budget. VISION §2 Weighting System. `fit(bytes)` is a QUERY OPERATOR, not a property of a device — it composes like any other filter.

## Design

Priority order from VISION §2: favorites/thumbs-up always in, currently-playing always in, user preferences, external ratings, per-target system weights, genre weights, then balanced fill of the remainder.

This is a knapsack-flavoured problem but does not need to be optimal — greedy by weight, then fill, is fine and far more explainable to a user than an optimal packer whose choices look arbitrary.

Must report WHAT WAS DROPPED and why. A silent truncation reads as 'everything fit' when it did not.

Guard the degenerate cases: budget smaller than the mandatory set (favorites alone exceed the card) must fail loudly rather than silently dropping favorites.

## Acceptance Criteria

- Mandatory set (favorites + currently playing) always included or the call fails with a typed error naming the overflow
- Output never exceeds the budget
- Deterministic for a fixed library + seed
- Drop report lists every excluded game with the reason
- Weights actually shift composition: raising a system weight measurably increases its share
