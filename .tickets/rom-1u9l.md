---
id: rom-1u9l
status: in_progress
deps: []
links: []
created: 2026-08-09T20:16:32Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [collections]
---

# SmartCollection schema + repository

Effect Schema for the one composite entity — `query + layout + path + materialization` — plus a repository over `smart_collections`. VISION §2, §10.

Replaces the earlier "TargetProfile schema" framing. There is no target, no profile, no device: a Smart Collection _is_ a folder that answers a query.

## Design notes

Schema is two nested documents on one row:

```
SmartCollection {
  id, name,
  query:  QueryNode        // JSON column
  source: CollectionId | null   // null = source is the store
  layout: Layout           // JSON column
  path: string
  materialization: "virtual" | "materialized"
  seed: number             // persisted so randomized selection is stable across retries
  systemWeights, genreWeights
}
```

`Layout` carries `defaults{folderTemplate, filenameTemplate}`, sparse per-system overrides, `systemAliases`, `allowedFormats`, `convertFrom`, sidecar/index declarations, and the ordinal-folder flag. Sparse overrides matter: a profile that repeats a near-identical block for 11+ systems is unusable, so `defaults` plus exceptions is the shape.

Both `query` and `layout` are stored as JSON strings in single columns, so the repository needs `Schema.parseJson` to decode on read and re-encode on write. That is the only mechanic here that differs from the existing `GameRepository` pattern in `packages/catalog/src/repository/`.

Refinement: `size` constraints and budget only make sense on `materialization: "materialized"`. Encode that so an invalid combination fails at parse time rather than surfacing as a confusing no-op mid-sync.

Migration drops any `targets` / `target_profiles` / `target_systems` tables from earlier drafts — they are collapsed into this one.

## Acceptance Criteria

- `SmartCollection`, `QueryNode`, and `Layout` Schemas; JSON columns round-trip through `Schema.parseJson`
- Sparse layout resolution: a system with no override inherits `defaults`
- Refinement rejects a size budget on a virtual collection
- Repository: `get`, `list`, `upsert`, `deleteById`, following the `GameRepository` shape (`Context.Service` + `SqlSchema` + `Default` Layer over `SqlClient`)
- Migration creates `smart_collections` with `source_id`, `layout`, `path`, `materialization`, `seed`
- `moon run collections:typecheck collections:test` green
