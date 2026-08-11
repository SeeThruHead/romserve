---
id: rom-kq1m
status: open
deps: []
links: []
created: 2026-08-11T01:59:40Z
type: task
priority: 2
assignee: Shane Keulen
tags: [collections]
---
# Guard collection references against deletion

A NotIn filter references another collection from inside the query JSON, where the foreign key system cannot see it. sourceId is a real column with an FK; NotIn is not. Two ways to reference a collection, one protected.

## Design

Not a corruption bug — resolveWith loads every referenced collection through the same path, so a dangling reference already fails with a typed CollectionNotFound at resolve time. The problem is that nothing stops you deleting a collection another one depends on, and you only discover it at the next sync.

Keep the query as JSON — it is a variant document that is always read whole, and Effect Schema validates it on decode. Do not normalise the query language to satisfy the FK system.

Instead have SmartCollectionRepository maintain a smart_collection_refs(collection_id, references_id) join table on upsert, derived from referencedCollections(query) plus sourceId. Then deletion can be blocked (or reported with its dependents) using real referential integrity, without touching the query shape.

Open choice, pick the simpler: block deletion with a typed error listing dependents, or allow it and surface a warning. Blocking is simpler and safer.

## Acceptance Criteria

- smart_collection_refs maintained on every upsert, including when a NotIn filter is added or removed
- Deleting a referenced collection fails with a typed error naming its dependents
- Deleting an unreferenced collection still works
- Rewriting a query to drop a NotIn filter releases the reference
- sourceId and NotIn references are both tracked

