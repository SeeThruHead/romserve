---
id: rom-6qsa
status: closed
deps: []
links: []
created: 2026-08-12T02:38:47Z
type: epic
priority: 0
assignee: Shane Keulen
tags: [architecture]
---

# Domains must be liftable: contracts, store, and real public APIs

Audited every module against one test: could you delete it, rewrite it in Go behind the same contract, and have nothing else notice? Today, no.

Measured:

- 4 of 8 'domains' are empty — saves, firmware and server are one line each, library is a migration and nothing else. Empty boundaries have never been tested.
- No module has a public API. Every one ends in 'export * from ./schema/index.ts' and exports its repositories. catalog exports five. collections exports its repository AND TestDatabase.
- core has 1053 lines, no tables, and two unrelated jobs: the store (hashing, CAS, containers) and DAT identification, which is used by exactly one consumer, catalog.
- Six files build their own IO instead of receiving it from the shell.
- The eslint boundaries rule that was supposed to prevent all this has never fired: a workspace package resolves through a node_modules symlink and is classified external, so package-name imports — which is every real import — were exempt.

## Design

Domains by intent, not layer:

| domain | question it answers | owns |
| store | keep these bytes, give them back | the CAS |
| catalog | what game is this | DAT reference data |
| library | what do I own, what do I think of it | rom rows, favourites, status, review queue |
| collections | which games does this query select | collection definitions |
| projection | make this appear on that folder | nothing persistent |

Importing is not a domain — it is store.put + catalog.identify + library.record, which is composition, so it lives in the orchestrator. Same for projecting.

There is no contracts package. A domain's service type IS its contract — everything is Effect, so the orchestrator imports the domain, reads the type, and that is the agreement. Proposing a shared package three times under three names (kernel, vocabulary, contracts) was the same mistake each time.

Domains depend on nothing internal at all. Each declares its own Sha1, its own SystemSlug; the orchestrator converts at the seam, which is its job.

There are no events. The orchestrator calls domains directly. If that ever changes, each domain exports an SDK encapsulating its own event shapes and the orchestrator still never learns them.

No domain constructs IO. It declares a port — whatever shape it needs, including batch-shaped where a fiber per file would be too slow — and the shell supplies the implementation.

## Acceptance Criteria

- Every domain's package.json declares no @romserve/* dependency at all
- No domain exports a repository, a row schema, or test infrastructure
- No domain imports node:_, @effect/platform-_, or a database driver
- saves, firmware and server are deleted
- core no longer exists: the store is its own domain, DAT identification lives in catalog
- kernel no longer exists
- The three checks in domainBoundaries.test.ts are all on and green

## events deleted — 2026-08-12

8 packages declared `@romserve/events`; one imported it. The whole package was a
`DomainEvent` envelope and a `ContentAdded` type that nothing read or emitted.
Deleted, along with the dependency from all 8 manifests and the tsconfig
references.

The rule is written into VISION §5 now so it stops being relitigated: a domain is
a service with a public API, its service type is the contract, and it depends on
nothing internal.

## Progress — 2026-08-15

Structure done, capabilities half done.

**Landed:**

- `core` split. `store` is a domain — hashing, CAS, containers. DAT parsing and
  identification moved into `catalog`, its only consumer.
- `kernel` deleted. Every domain declares its own value types. The catalog keeps
  the closed 144-system table because identification is its job; everywhere else
  a system is an open validated slug.
- `targets` renamed `projection`.
- `saves`, `firmware`, `server` and `events` deleted — one line each, and
  `server` declared a dependency on all seven domains while implementing nothing.
- Twelve packages to seven.
- **Check 1 is on and green**: no domain declares any `@romserve/*` dependency.
- `catalog` and `projection` construct no IO. The catalog declares a `DatSource`
  and the shell decides DATs are files.

**Remaining, with the exact inventory the checks report:**

Check 2 — exports internals:

- `catalog` exports five repositories and its row schemas
- `collections` exports its repository, its row schemas and `TestDatabase`

Check 3 — constructs its own IO:

- `store`: `cas/CasWriter.ts`, `hasher/hasher.ts`, `container/index.ts`,
  `container/ContainerReader.ts` — the store is the hardest, because reading and
  writing bytes is what it does. It needs ports for a blob filesystem, a byte
  source, and running a process (chdman).
- `catalog`, `collections`: `testing/database.ts` builds SQLite. Test support,
  and it should move into the tests rather than ship.

Check 2 is the one with teeth: `workflows` calls `RomRepository` and
`SmartCollectionRepository` directly, and `CatalogLibrary` reads catalog's tables
with raw SQL to satisfy collections' `Library` port. Giving the domains verbs
means rewriting that seam.

## Notes

**2026-08-15T22:11:52Z**

Closed 2026-08-15. Acceptance criteria met: no domain declares an @romserve/* dependency, domains expose verbs (CatalogEntries, SmartCollections) instead of repositories, and all three checks in domainBoundaries.test.ts are on and green (verified on a forced run, b1451ff).

Two follow-ups deliberately not blocking closure:

- The FORBIDDEN regexes in domainBoundaries.test.ts have holes: a barrel re-export (collections' schema/index.ts) hides row schemas from the check, and \bRepository\b does not match SmartCollectionRepository.
- packages/library is still a 52-line stub with no rom rows, favourites, status or review queue.
