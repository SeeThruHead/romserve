---
id: rom-g93m
status: open
deps: []
links: []
created: 2026-08-11T01:59:40Z
type: task
priority: 2
assignee: Shane Keulen
tags: [architecture]
---
# Effect Schema for every domain type

VISION §12 requires Effect Schema for every type that crosses a module boundary, represents a domain entity, or touches IO. An audit found 14 plain type declarations, several of which qualify.

## Design

Convert (domain entities / cross-boundary / wire-bound):
  events/DomainEvent and core/ContentAdded — events exist to cross boundaries; these especially
  core/FileHashes { sha1, crc32, md5, size }
  core/DatMatch { game, rom, system }
  core/CasWriteInput | CasWriteResult | CasWriteItem
  workflows/HashedFile
  workflows/SyncOutcome — the result an RPC or HTTP handler would return; strongest case of the lot
  workflows/planProjection: ProjectionPlan, SkippedCandidate, PlannedCollision
  targets/Collisions

Leave as plain TS, and say why in the ticket when closing:
  MemoryProjectionState (a Map, test infrastructure, not serialisable)
  SymlinkProjectionConfig (layer construction input, never crosses a wire)
  Classifier (a function type — cannot be a Schema)
  ImportFlowError (a union of Data.TaggedError classes, which is already the idiomatic Effect error representation)

Use branded primitives where they exist rather than bare string/number — Sha1 is already branded in catalog, and core's FileHashes should not be re-declaring a loose string.

## Acceptance Criteria

- Every type listed for conversion is an Effect Schema with a derived TS type
- Encode/decode round-trips are tested for the ones that get persisted or returned from a flow
- The deliberate exceptions are documented in the ticket with reasons
- No behaviour change; full suite green

