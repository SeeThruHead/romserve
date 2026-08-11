---
id: rom-g93m
status: closed
deps: [rom-p314]
links: []
created: 2026-08-11T01:59:40Z
type: epic
priority: 2
assignee: Shane Keulen
tags: [architecture]
---

# Modelling audit: illegal states and primitive obsession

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

## Audit complete — every finding has a ticket

Full sweep of `packages/*/src` and `apps/*/src` (UI design tokens excluded — they are styling constants, not domain values).

**Duplicate definitions of one concept — the worst class, because the type system is actively lying:**

| Concept            | Where                                                                                                                   | Problem                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `Sha1`             | `catalog/schema/primitives.ts` **and** `core/cas/CasWriter.ts`                                                          | Declared twice, identically, as two incompatible brands    |
| `SystemSlug`       | catalog (closed `Literals` of 6) **vs** collections (open `String.check`, unbranded) **vs** `core/dat` (plain `string`) | Same field, three different types, two different semantics |
| `TagString`        | catalog (branded) **vs** collections (unbranded)                                                                        | Declared twice                                             |
| `/^[a-f0-9]{40}$/` | catalog primitives, core CasWriter, targets projection                                                                  | The same regex copy-pasted into three files                |

**Children:**

| Ticket     | Scope                                                                       |
| ---------- | --------------------------------------------------------------------------- |
| `rom-p314` | `packages/kernel` — shared branded primitives. **Blocks everything below.** |
| `rom-85s6` | Primitives: core (hasher, cas, dat, events)                                 |
| `rom-y7ip` | Primitives: catalog                                                         |
| `rom-l82v` | Primitives: collections                                                     |
| `rom-dasi` | Primitives: targets, workflows, cli                                         |
| `rom-pi35` | Illegal states: `ImportPlan` flag + optional fields                         |
| `rom-p0aq` | Illegal states: virtual collections and size budgets                        |
| `rom-f3dc` | Illegal states: matched-ness as nullable `gameId`                           |
| `rom-lbbr` | Illegal states: sentinels and boolean flags (4 sites)                       |

**Deliberately left as plain types**, recorded so they are not "fixed" later: free text (`title`, `name`, `detail`, DAT `description`), `MemoryProjectionState` (a `Map`, test infrastructure), `Classifier` (a function type — cannot be a Schema), `ImportFlowError` (a union of `Data.TaggedError` classes, already idiomatic), and `packages/ui` design tokens.

## Closing — 2026-08-11

All nine children closed, plus rom-dtb4 (`DatName`) which the audit's own
"typed as free text for now" note turned into a follow-up.

### What the sweep looks like now

- No `/^[a-f0-9]{40}$/` outside the kernel.
- `Sha1`, `Crc32`, `Md5` are three brands. Passing one where another belongs is a
  compile error, in the one place where confusing them corrupts the CAS.
- `SystemSlug` has one definition, in the kernel.
- No bare `sha1:`/`crc32:`/`md5:`/`system:`/`sourcePath:` string field remains in
  `packages/*/src` or `apps/*/src`.
- `SmartCollection` splits virtual from materialized so a size budget on a
  virtual collection is untypeable rather than merely rejected. `ImportPlan` is a
  tagged union. `Rom` is `Identified | Unidentified`.

### Closed last, in this pass

`DatIndex` and `DatCatalog` still took `sha1: string`, `crc32: string`,
`md5: string` — the audit's own worst-case class, at the identification
boundary, surviving because they are lookup arguments rather than struct fields.
They now take the brands, and `DatCatalogLive` takes an `AbsolutePath`.

That deleted three tests. "SHA1 lookup is case-insensitive" and its CRC32 and MD5
twins existed because callers passed raw uppercase DAT hex; a `Sha1` is lowercase
by construction, so the `.toLowerCase()` inside each lookup was defending against
a value the type no longer permits. The defence and its tests are gone.

### Deliberately not done: the struct-to-Schema conversions

The epic's first list — `FileHashes`, `DatMatch`, `CasWriteInput`/`Result`/`Item`,
`HashedFile`, `ProjectionPlan`, `SkippedCandidate`, `PlannedCollision`,
`Collisions` — are still plain TS types whose **fields** are branded kernel
Schemas. They were left that way on purpose:

- None is persisted or returned across a process boundary. They are arguments and
  return values of in-process functions.
- What a Schema buys is decode from unknown input and encode to a wire. Neither
  applies: every one of these is constructed in TypeScript from already-decoded
  values, so a Schema would add a validation pass that can only re-check what the
  branded fields already guarantee.
- The things that _are_ persisted or crossing a wire — `DomainEvent`,
  `ContentAdded`, every row schema, `LinkSpec`, `ProjectionReport`,
  `ImportOutcome`, `SmartCollection` — are Schemas, with round-trip property
  tests.

`workflows/SyncOutcome` is gone: "sync" left the ubiquitous language, and its
replacement `ProjectionOutcome` is composed of schema'd parts.

If the intent was Schemas everywhere regardless of whether anything decodes them,
this is the one item to reopen — it is a judgement call, and it is recorded here
rather than quietly dropped.

### Still plain, and why

Free text stays `string`: a game `title`, a collection `name`, a failure
`detail`, a DAT `description`. Concatenating two titles really does produce a
title. `Classifier` is a function type and cannot be a Schema. `ImportFlowError`
is a union of `Data.TaggedError` classes, already the idiomatic representation.
`packages/ui` design tokens are styling constants, not domain values.
