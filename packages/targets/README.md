# @romserve/targets

Writes a resolved collection to a folder. Pure IO — this package holds no domain
knowledge: no queries, no ratings, no device concept.

## What it owns

- `ProjectionWriter` — the batch interface both materialization modes satisfy
- `SymlinkProjection` — the virtual layer: per-file symlinks into the CAS
- `RsyncProjection` — the materialized layer: a staging tree, then rsync
- `ProjectionFs` — the filesystem access a projection needs, as a port
- `NodeProjectionFs` / `MemoryProjectionFs` — its two implementations
- `Rsync` — a wrapper around the rsync binary, and `RsyncBinary`, its layer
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

### `ProjectionFs`

```
read            (root)            => Effect<ReadonlyArray<ProjectionEntry>, ProjectionFailure>
ensureDirectory (root)            => Effect<void, ProjectionFailure>
link            (root, requests)  => Effect<ReadonlyArray<LinkOutcome>, ProjectionFailure>
remove          (root, names)     => Effect<number, ProjectionFailure>
```

A projection does no IO itself; it asks this service. Two consequences:

- **Every operation takes a batch.** A projection runs to 200k entries, and an
  Effect per entry costs more than the syscall it wraps. Batching lives in the
  interface rather than being fought for underneath it.
- **`effect/FileSystem` cannot be used.** It has no `lstat`, and its `stat`
  follows symlinks — a link reports as `type: "File"`. "Is this entry a link,
  and to what?" is the whole of `reconcile`'s read, so the platform service
  cannot express it.

`MemoryProjectionFs` keeps a `Map` per root. It replaced a second fake
`ProjectionWriter`: with the filesystem injected, the shipping writer runs in a
test without disk, so a parallel in-memory writer only tested code nobody runs.
One integration test still writes real symlinks, and the perf test still uses
real disk — those are the claims the memory layer cannot make.

### `Rsync`

```
run(options: { source, destination, deleteExtraneous, followSymlinks, modifyWindow, dryRun })
  => Effect<RsyncReport, RsyncFailure>
```

It knows nothing about projections, collections or ROMs — it moves the contents
of one directory into another. It lives here rather than in a package of its own
because targets is its only consumer; the moment saves needs it, it moves.

- **Directories only, contents to contents.** rsync's trailing-slash rule
  (`src` copies the folder, `src/` copies what is inside it) is the standard way
  to bury a tree one level too deep. The service always appends the slash, so
  that mistake cannot be made through it.
- **`--info=stats2` for the report.** It gives created, deleted, transferred and
  bytes as four numbers. `--itemize-changes` answers the same question with a
  line per entry — 200k lines to re-derive totals rsync already counted.
- **Exit codes stay meaningful.** 23 is a partial transfer, 24 is source files
  that vanished mid-run; they arrive as distinct `reason`s alongside the code and
  stderr rather than collapsing into a generic failure. A missing binary is not
  an exit code at all — it is a spawn failure, reported as `not-installed`.
- **`unsupported-rsync`** is what you get from an rsync too old for `--info`:
  the copy happened but the totals cannot be read, and a made-up report would be
  worse than an error.

`ChildProcessSpawner` is required, never constructed. Tests run on Node and
supply the Node spawner; Bun's is a re-export of it.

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

## `RsyncProjection`

`layer({ storeRoot, stagingRoot })` — the materialized target. It performs no IO
of its own; it composes `ProjectionFs` and `Rsync`.

```
reconcile the staging tree (the same writeLinks SymlinkProjection uses)
  → rsync -aL --delete --modify-window=2 --exclude=.romserve-projection staging/ target/
```

- **The staging tree is not scaffolding — it is how the rename is expressed.**
  The source is a CAS blob at `store/ab/abcdef…`; the card needs
  `snes/Chrono Trigger.sfc`. rsync has no per-file rename, and `--files-from`
  preserves relative paths, so the source it copies must already carry the
  projected names. That is exactly what the symlink writer produces.
- **Staging is reconciled, not rebuilt.** It persists between runs, so a second
  run rewrites only the links that changed.
- **Symlinks plus `-L`, never hard links.** The ticket offered hard links when
  staging shares a filesystem with the CAS. It buys nothing: the destination is
  by definition a different filesystem — that is what materializing means — so
  rsync copies the bytes either way, and `-L` costs a flag.
- **`--modify-window=2`.** Every SD card in the fleet is FAT32, which stores
  mtimes at 2-second granularity. Without it rsync sees every file as changed
  and re-copies the whole card on every run.
- **`--delete` is guarded by a marker.** A `.romserve-projection` file is
  written into every target. A non-empty folder without one is refused, so
  pointing a collection at a photo library reports rather than empties it. The
  marker is `--exclude`d, which also protects it from `--delete`, and keeps it
  out of the transferred count.
- **What rsync deleted from the original design:** the manifest (rsync compares
  size and mtime, which is the same trick and better tested), per-file copy
  logic, resume, and progress reporting.

`created` is rsync's _files transferred_, `removed` its _files deleted_. Both
count what actually moved rather than what was asked for, which is the useful
number after a partial run.
