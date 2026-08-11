---
id: rom-f3dc
status: closed
deps: []
links: []
created: 2026-08-11T02:09:40Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [catalog]
---

# Illegal states: matched-ness encoded as nullable fields

Rom and Candidate use nullable gameId to mean 'unmatched', while ImportOutcome models the same distinction as a proper union. The domain contradicts itself.

## Design

catalog Rom:
gameId: NullOr(GameId) — null means unmatched. But a matched rom must have a gameId and an unmatched one must not, and nothing enforces either. ImportOutcome (Matched | Unmatched) already models this correctly one file away.

catalog Game:
Every field is nullable — title, system, year, all three ratings. A Game with no title and no system is representable and meaningless. At minimum system should be required; decide on title.

collections Candidate:
gameId: NullOr(Number) carries the same matched/unmatched meaning implicitly.
Three independent nullable ratings conflate 'unrated' with 'rated 0' only by convention. Consider a Ratings value object, or Option per source, and say which.

Convert Rom and Candidate to unions mirroring ImportOutcome, or justify in the ticket why the row shape must stay flat for SQL. If flat is required for persistence, the domain type and the row type diverge — which is exactly what Schema encode/decode is for.

## Acceptance Criteria

- A matched rom without a gameId is unrepresentable, or the flat-row decision is recorded with its reason
- Game cannot be constructed with neither title nor system
- Candidate's matched-ness is explicit
- Full suite green

## Outcome

**Rom is a union; the row stays flat.** `Rom` is now
`Identified | Unidentified`, mirroring `ImportOutcome`, and only `Identified`
carries a `gameId`. SQL has no unions, so `RomRow` keeps the nullable column and
the repository maps between them with `romFromRow` / `rowFromRom`.

The mapping is two plain functions rather than a Schema transformation. Both
directions are total, and a `decodeTo` pair had to thread branded and unbranded
forms past each other in opposite directions for no gain in safety. A property
test pins the round trip.

Nothing outside the repository sees `RomRow`.

**Game requires a title and a system.** Both were nullable, which made a game
with neither representable and meaningless, and made every reader of `title`
invent its own fallback. The ratings stay nullable: unrated is a real state and
is not the same as rated zero.

**Candidate was already done.** It is `LibraryEntry` now, and its `gameId` was
removed when the kernel was trimmed — nothing ever read it. Collections does not
need catalog's ids.

**The three ratings became one value object.** `ratingIgdb` / `ratingMoby` /
`ratingUser` were three parallel fields named after their sources, and every
reader looked one up *by source* — which made `ratingOf` a chain of comparisons
and the fallback order a repeated `??` chain. They are now
`ratings: { igdb, moby, user }` keyed by the same `RatingSource` the query
filters use, so `ratingOf` is an index and the fallback lives in one named
function. `null` still means unrated.

`Game` keeps its flat rating columns: it is a row, and one table column per
source is what SQL wants.
