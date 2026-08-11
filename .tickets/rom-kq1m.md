---
id: rom-kq1m
status: closed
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

## Outcome

`smart_collection_refs(collection_id, references_id)` is derived from the query
on every upsert, from `referencedCollections(query)` plus `sourceId`. Deleting a
referenced collection fails with `CollectionInUse`, naming its dependents.

**The query stays JSON.** It is a variant document, always read whole, and Effect
Schema validates it on decode. Normalising the query language so the FK system
could see inside it would be the wrong way round; deriving a ref table from it on
write costs one delete and one insert per upsert.

**Blocking, not warning** — the open choice in the ticket. It is simpler, and it
is the half that cannot silently break at the next projection.

Rewriting a query to drop a `NotIn` releases the reference, because the table is
rebuilt from the query rather than appended to.

**The ordering test I wrote for rom-goi7 was wrong** and this ticket caught it.
It asserted that _catalog_ migrations sort above _collections_ ones, which is a
per-module rule dressed up as a global one — adding `3002` to collections broke
it immediately. The invariant is module-agnostic: ids are unique, and anything
added after the original 1001/2001 pair sorts above both. Rewritten to say that,
and to check both modules' new schema lands on a database that only has the
original pair.
