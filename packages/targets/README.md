# @romserve/targets

Writes a resolved collection to a folder. Pure IO — this package holds no domain
knowledge: no queries, no ratings, no device concept.

## What it owns

- `ProjectionWriter` — the batch interface both materialization modes satisfy
- `SymlinkProjection` — the virtual layer: per-file symlinks into the CAS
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

## `SymlinkProjection`

`layer({ storeRoot })` — links point at `storeRoot/<first2>/<sha1>`, matching the
CAS sharding in VISION §9.

- **Per-file, never per-folder.** The CAS is sharded by hash so there is no
  per-system directory to link at, and a collection is a subset anyway.
- **Renaming is free.** A blob has no name, so the link name _is_ the filename:
  a rename creates one link and drops one, moving zero bytes.
- **A regular file where a link is expected is never overwritten** — it comes
  back as `occupied-by-real-file`. Anything the user put there by hand survives.
- **A missing blob still gets a link.** A dangling symlink makes absence visible
  in the folder rather than silently omitting the game, which is the behaviour
  git-annex settled on for the same problem.
- `reconcile` reads existing links with `readlink` — microseconds each — and
  diffs against desired, so an unchanged rerun does no writes at all.

The perf test is opt-in: `ROMSERVE_PERF=1`. It projects 200k links and asserts a
floor of 10k/sec; measured baselines are ~155k/sec on Linux and ~21k/sec on
macOS APFS.
