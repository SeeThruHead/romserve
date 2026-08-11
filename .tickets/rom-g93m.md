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

# Effect Schema for every domain type, and no primitive obsession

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

## No primitive obsession (VISION §12)

**If an operation valid on the primitive is not valid on the domain value, it must not be that primitive.** Uppercasing a SHA1 does not yield a SHA1. Concatenating two paths yields a path only by accident of the separator. Every such value becomes a branded, refined Schema.

Audit of what is bare `string`/`number` today (30+ sites, worst first):

- **`core/hasher/hasher.ts`** — `sha1`, `crc32`, `md5` are all `readonly x: string`. Three different hash algorithms, mutually interchangeable, in the one place where mixing them silently corrupts the CAS.
- **`targets/schema/projection.ts`** — `LinkSpec.sha1` _re-declares_ `/^[a-f0-9]{40}$/` and validates without branding. So it catches malformed input but a validated-string still is not distinguishable from any other validated-string. The duplicated regex is the tell.
- **`core/cas/CasWriter.ts`** — `path`, `sourcePath` as `string`; a store root and a source file are the same type.
- **`core/dat/index.ts`** — `system: string` while collections has `SystemSlug`.
- **`collections/schema/candidate.ts`** — `sha1`, `format` bare.
- **`catalog`** — `sourcePath`, `format` as `Schema.String`.

Genuinely free text stays a string: a game `title`, a collection `name`, a failure `detail`. Concatenating two titles really does produce a title.

## The blocker this exposes: branded primitives need a home

`Sha1` exists in `catalog`. `core`, `targets`, and `collections` all need it, and **domains may not import each other** (`eslint-plugin-boundaries`), which is exactly why `LinkSpec` re-declared the regex instead of reusing it.

This is not speculative extraction — four packages need the same vocabulary today. Recommended: a `packages/kernel` holding only branded primitive Schemas (`Sha1`, `Crc32`, `Md5`, `SystemSlug`, `TagString`, `RelativePath`, `AbsolutePath`, `ByteSize`, ids). Types and Schemas only, no services, no IO, no domain logic — so it cannot become a dumping ground. It is not a domain, so the boundaries rule permits every package to depend on it; add it to the eslint element list explicitly so that stays intentional rather than accidental.

Name it for what it is per the shared-infra rule — `kernel` (shared vocabulary), not `common` or `shared`.

## Acceptance Criteria (revised)

- `packages/kernel` exists holding branded primitive Schemas, and is depended on by core, catalog, collections, targets
- `Sha1`, `Crc32`, `Md5` are distinct branded types; passing one where another is expected is a compile error
- No `/^[a-f0-9]{40}$/` appears in more than one file
- `SystemSlug` has exactly one definition
- Paths are branded and a store root cannot be passed where a relative link name is expected
- Free text (title, name, detail) stays `string`, and the ticket records why
- Full suite green with no behaviour change

## Illegal states, not just primitives

Branding is half of it. The other half is shape — a struct of optional fields that permits a meaningless combination is the same failure at a different level. Two in this codebase:

- **`SmartCollection`** carries a refinement rejecting a `Fit(bytes)` operator on a `virtual` collection. That is a runtime check standing in for a modelling decision. Split the variants so a virtual collection has no size budget in its type at all, and the combination becomes untypeable rather than merely invalid.
- **`ImportPlan`** (apps/cli) is `{ status: "MATCHED" | "UNKNOWN", system?, canonicalName?, ... }`, which permits `UNKNOWN` with a canonical name and `MATCHED` with neither. Make it a tagged union.

Both are worth doing in this ticket — the branding work touches the same declarations.
