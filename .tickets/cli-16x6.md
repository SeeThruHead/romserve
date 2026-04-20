---
id: cli-16x6
status: closed
deps: []
links: []
created: 2026-04-18T19:12:12Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, schema]
---
# Catalog domain Schema types

Effect Schema types under packages/catalog/src/schema/: branded primitives (Sha1, GameId, SystemSlug, TagString with namespace:value pattern), aggregates (Rom, Game, RomTag, GameTag, ImportReview), and the ImportOutcome tagged union (Matched | Inferrable | Refused). Pure Schema — no SQL yet.

## Acceptance Criteria

- Each branded primitive rejects malformed input via Schema
- ImportOutcome is a Schema.Union of three TaggedStructs
- Property-based test (fast-check): Schema.encode/decode round-trip for every type
- Illegal states unrepresentable: Matched requires gameId (non-null), Refused forbids sha1

