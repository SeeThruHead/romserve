# @romserve/targets

Writes a resolved collection to a folder. Pure IO — this package holds no domain
knowledge: no queries, no ratings, no device concept.

## What it owns

- `ProjectionWriter` — the batch interface both materialization modes satisfy
- `MemoryProjection` — an in-memory layer for orchestrator tests
- Collision detection and chunking, shared by every implementation

## Services

### `ProjectionWriter`

```
project   (path: string, specs: ReadonlyArray<LinkSpec>)   => Effect<ProjectionReport, ProjectionFailure>
reconcile (path: string, desired: ReadonlyArray<LinkSpec>) => Effect<ProjectionReport, ProjectionFailure>
```

`project` writes and leaves anything else in the folder alone. `reconcile`
additionally prunes what is no longer desired — that is the difference between
the two, and it is the whole incremental story: a rerun after adding ten games
touches ten entries, not two hundred thousand.

The interface is deliberately identical for `virtual` and `materialized`. The
mode is a Layer choice made when the flow is constructed, never a runtime branch.

## Schemas

`LinkSpec` is `{ name, sha1, sizeBytes }`. `name` is the path **relative to the
target folder** and may contain separators, since layouts nest by system.

`ProjectionReport` is `{ created, unchanged, removed, failed }`.

## Non-obvious behaviour

- **Partial failure is data, not an error.** A single bad name must never abort
  the other 199,999 entries, so per-spec problems come back in `failed[]` with a
  `reason` and `detail`. The error channel — `ProjectionFailure` — is reserved
  for conditions that stop the whole run: the path is unwritable, not a
  directory, or the disk is full.
- **Collisions are detected before anything is written.** Two different blobs
  rendering to the same name means neither is written and both are reported;
  silently letting one clobber the other produces a projection quietly missing
  games. The _same_ blob listed twice under one name is a harmless duplicate and
  is deduplicated without complaint.
- **Batches are chunked at `CHUNK_SIZE` (5000) internally.** That is ~40 fibers
  for a 200k projection instead of 200,000, which keeps progress reporting and
  interruption possible without paying per-file fiber overhead. Chunking is an
  implementation detail and is not visible in the interface.
