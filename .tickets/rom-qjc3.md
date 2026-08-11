---
id: rom-qjc3
status: closed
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

## Outcome

`applyFit` returns `Fitted { taken, dropped }` or `Overflow { mandatoryBytes,
budget }`, and `SmartCollectionEngine.resolve` returns a `Resolution`
— `{ entries, dropped }` — rather than a bare list.

**Favourites and whatever is being played go in first and are never traded
away.** They are promises to the user, not candidates. Previously `Fit` was a
plain greedy fold over the sorted list, so a favourite that happened to sort late
was dropped silently to make room for something nobody asked for.

**If the mandatory set alone overflows, it does not pack.** There is no honest
answer, so `Overflow` names the two numbers and the collection is left untouched
— the caller is told what it would have cost rather than handed a set with a
promise broken inside it.

**The drop report reaches the CLI.** `project --dry-run` prints
`Dropped N to fit the budget:` and names every game. A silent truncation reads as
"everything fit", which is exactly the failure the ticket was filed against.

The fill is greedy in the order the query already produced, not optimal. An
optimal packer fits marginally more and chooses in ways nobody can explain, and
this is a number the user has to trust at a glance.

### Verified against the real collection

554 real Game Boy roms, 109MB, squeezed into 20MB:

```
120 file(s), 20.0 MiB across 1 folder(s); 120 game(s) resolved
Dropped 434 to fit the budget:
```

Exactly at budget, never over, and every excluded game named.

### Not done here

**Weights do not yet shift composition.** `systemWeights` and `genreWeights` are
columns on the collection that nothing reads. That is the other half of this
ticket's title and it is a separate mechanism — a weighted interleave before the
budget is applied, not a change to the budget itself. Filed as rom-mgnd so the
Fit half can land rather than sitting behind it.
