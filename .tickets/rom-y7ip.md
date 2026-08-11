---
id: rom-y7ip
status: closed
deps: [rom-p314]
links: []
created: 2026-08-11T02:08:40Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [catalog]
---

# Primitives: catalog

## Design

schema/primitives.ts
Move Sha1, SystemSlug, TagString to kernel; re-export or import.
SystemSlug is currently Schema.Literals of six systems — a closed enum contradicting VISION §2's 'no capability registry, system is just a column'. Reconcile with collections' open pattern; open + branded is the version consistent with the vision.

schema/rows.ts
Rom.sourcePath: Schema.String -> AbsolutePath
Rom.format: Schema.String -> RomFormat
Rom.part: NullOr(String) -> structured (disc/side ordinal) or documented as free text
Game.year: NullOr(Number.isInt) -> Year (bounded, e.g. 1970..2100)
Game.ratingIgdb/ratingMoby: NullOr(Number) -> Rating (bounded 0..10)
Game.ratingUser: NullOr(Number.isInt) -> Rating
ImportReview.id: inline Number check -> branded ImportReviewId
ImportReview.sourcePath: Schema.String -> AbsolutePath
ImportReview.discoveredAt: Schema.String -> Iso8601 (a timestamp is not a string)
Game.title / displayNameOverride -> keep (free text)

schema/import-outcome.ts
Matched.sourcePath / Unmatched.sourcePath: Schema.String -> AbsolutePath

## Acceptance Criteria

- No bare string/number for a domain value in packages/catalog
- ImportReviewId is branded and distinct from GameId
- discoveredAt is a timestamp type, not a string
- Full suite green

## Findings

- **`SystemSlug` was a closed six-value enum**, contradicting VISION §2 ("system
  is just a column, there is no capability registry"). Now open and branded, from
  kernel. Two tests encoded the closed assumption — one asserted `n64` was
  rejected — and were rewritten to assert shape rather than membership.
- **`Rom.format` could not always be derived.** It was `formatFromPath(sourcePath)`,
  which returns `""` for a file with no extension and garbage like `-` for a path
  ending in `/.-`. Branding turned both into hard failures, which is correct:
  a file with no extension has no format. `format` is now `NullOr(RomFormat)` and
  the derivation parses rather than asserts — `Schema.decodeUnknownOption`, null
  on failure. Previously an empty string was silently stored as the format.
- `ImportReview.id` is a branded `ImportReviewId`, distinct from `GameId`; it was
  an inline anonymous number check.
- `discoveredAt` is `Iso8601`, not a string. Ratings are bounded `Rating`, years
  are bounded `Year`, source paths are `AbsolutePath`.
