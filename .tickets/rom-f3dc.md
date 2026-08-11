---
id: rom-f3dc
status: open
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

