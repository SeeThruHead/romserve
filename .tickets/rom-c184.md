---
id: rom-c184
status: open
deps: []
links: []
created: 2026-08-15T22:12:38Z
type: task
priority: 0
assignee: Shane Keulen
parent: rom-7ma0
tags: [server, rpc]
---
# RPC contract over the domain services

Define the Effect RPC surface. This is the foundation every other ticket in the epic sits on, and it is a new shell over existing services — no domain changes.

The domains already expose verbs after rom-6qsa: GameCatalog, CatalogEntries, SmartCollections, SmartCollectionEngine, ImportFlow, ProjectCollectionFlow, ImportReviewRepository. The RPC group is a projection of those, not a new model.

## Design

One RpcGroup per domain area rather than one flat surface, so a group can move to its own process later without renaming anything:

  Import    importDirectory, importStatus
  Catalog   identify, entries, systems
  Review    listUnmatched, proposeMatch, confirmMatch, tag
  Collections  list, get, create, update, resolve
  Projection   preview, project, reconcile

Requests and responses are Effect Schema (VISION 12), reusing the branded types the domains already declare — Sha1, SystemSlug, CollectionId, TagString. Do not introduce wire-only duplicates of these; the brand is the point.

Errors cross the wire as tagged Schema errors, not strings. The existing domain errors (DatCatalogError, HasherError, ProjectionWriteError) already carry structure; keep it.

Long operations (importDirectory over a large folder) must be streaming or job-shaped rather than one blocking call — an agent needs progress, and a 40-minute request is not a request. Prefer returning a job id plus a stream/poll endpoint over holding the connection.

## Acceptance Criteria

- Every RPC request and response type is an Effect Schema, no plain interfaces on the wire
- Branded domain types survive the round trip: a Sha1 decoded server-side is a Sha1, not a string
- Errors arrive as tagged values the client can match on
- A long import reports progress rather than blocking to completion
- The group definitions live in a package both server and client depend on, and neither imports the other

