# @romserve/collections

The Smart Collection domain: the one composite entity in RomServe.

```
SmartCollection = query + layout + path + materialization
```

A collection is a folder that answers a query. There are no devices, targets, or
device profiles anywhere in this package — see VISION §2.

## What it owns

- The `SmartCollection` schema and its two halves, `QueryNode` and `Layout`
- The `smart_collections` table, its migration, and its repository
- Query resolution — `SmartCollectionEngine`

## Schemas

### `SmartCollection`

| Field             | Type                          | Notes                                                       |
| ----------------- | ----------------------------- | ----------------------------------------------------------- |
| `id`              | `CollectionId`                | branded positive integer                                    |
| `name`            | `string`                      | non-empty                                                   |
| `query`           | `QueryNode`                   | which ROMs                                                  |
| `sourceId`        | `CollectionId \| null`        | `null` = the candidate pool is the store                    |
| `layout`          | `Layout`                      | what bytes go where                                         |
| `path`            | `string`                      | folder to write; transport is the OS's problem              |
| `materialization` | `"virtual" \| "materialized"` | selects the `ProjectionWriter` layer                        |
| `seed`            | `number`                      | persisted, so randomized selection is stable across retries |
| `systemWeights`   | `Record<string, number>`      |                                                             |
| `genreWeights`    | `Record<string, number>`      |                                                             |

A cross-field check rejects a `Fit(bytes)` operator on a `virtual` collection:
symlinks consume no space, so a size budget there is meaningless. It fails at
parse time rather than surfacing as a confusing no-op mid-sync.

### `SmartCollectionRow`

The same entity with `query`, `layout`, `systemWeights`, and `genreWeights` as
`Schema.fromJsonString(...)` columns. This is what the repository reads and
writes; `SmartCollection` is the in-memory form.

### `QueryNode`

`{ filters, operators }`. One kind of query — there is no capability query, taste
query, or size query, because those are usage patterns rather than types.

Filters: `System`, `Tag`, `Rating`, `LibraryStatus`, `Favorited`, `NotIn`.
Operators: `TopN`, `Fit`, `Shuffle`.

`NotIn` is what makes partitioning work — "split 512GB across two 256GB cards" is
two collections, the second excluding the first, with no dedicated feature.

Helpers: `hasFit(query)`, `referencedCollections(query)`.

### `Layout`

`defaults` plus **sparse** per-system overrides, so a layout that behaves the
same for every system is a few lines and only the exceptional systems get
entries. Also carries `systemAliases`, `ordinalFolders`, `sidecars`, `sanitize`.

Helpers: `rulesFor(layout, system)` resolves defaults + override;
`aliasFor(layout, system)`.

## Services

### `SmartCollectionRepository`

```
upsert     (collection: SmartCollectionRow) => Effect<void, SchemaError | SqlError>
findById   (id: CollectionId) => Effect<Option<SmartCollectionRow>, SchemaError | SqlError>
list       () => Effect<ReadonlyArray<SmartCollectionRow>, SchemaError | SqlError>
deleteById (id: CollectionId) => Effect<void, SchemaError | SqlError>
```

`Default` layer requires `SqlClient`.

### `SmartCollectionEngine`

```
resolve (id: CollectionId)
  => Effect<ReadonlyArray<LibraryEntry>, CollectionCycle | CollectionNotFound | Error>
```

`Default` layer requires `SmartCollectionRepository` and `LibraryEntrySource`.

Resolution order within a collection: pool (store or parent) → filters →
`NotIn` exclusions → deterministic sort → operators, in declared order.

Errors: `CollectionCycle` carries the full `path` of ids that formed the loop;
`CollectionNotFound` carries the missing id.

### `Library`

```
entries () => Effect<ReadonlyArray<LibraryEntry>>
```

The library the engine queries — VISION §2's `Store → Library → Smart
Collections`. A **port** for now, not an implementation: the engine cannot read
`roms`/`games` because domains may not reach into another domain's tables, so
the orchestrator supplies a catalog-backed layer. `Library.fixed(entries)` is
provided for tests.

This port is temporary by design. When `packages/library` grows a real public
service, this stops being a port and the orchestrator passes that service
directly. It was previously called `LibraryEntrySource`, which named the plumbing
rather than the domain and hid that eventual collapse.

## Non-obvious behaviour

- **This package owns its own SQL client and migrator.** Domains may not import
  each other (enforced by `eslint-plugin-boundaries`), so it cannot reuse
  `@romserve/catalog`'s. The two migrators coexist in one database by using
  different bookkeeping tables — `collections_migrations` here,
  `sql_migrations` in catalog.
- **The `Fit`-on-virtual check parses the JSON column when needed.** Struct-level
  checks run against the encoded row too, where `query` is still a string, so the
  filter accepts either representation. Without that, the check silently passed
  on the write path.

- **The engine never queries the store.** It declares the `LibraryEntrySource` port
  and receives the whole candidate set once, which is also what the performance
  design calls for: 200k rows of `(sha1, title, system, size)` is ~40MB, so
  selection happens in memory rather than as per-game SQL.
- **Seeded shuffle is mulberry32**, four lines of integer math rather than a
  dependency. Rotation is achieved by changing the seed — an input — so
  resolution stays a pure function of `(library, collection, seed)`.
- **A cycle can only be created by updating an existing collection.** The
  `source_id` foreign key rejects a forward reference to a row that does not
  exist yet, so `a -> b -> a` is reachable only via a later update. Cycle
  detection is still required, and is tested that way.
