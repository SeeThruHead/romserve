---
id: rom-0vrq
status: closed
deps: [rom-v27y]
links: []
created: 2026-08-11T03:24:59Z
type: task
priority: 1
assignee: Shane Keulen
tags: [platform]
---

# Rsync service

A service that wraps the rsync binary, separate from any projection. If saves or anything else later needs rsync, it is already there.

## Design

Wrap effect/unstable/process ChildProcess (BunChildProcessSpawner supplies the platform side). The service takes source, destination and options; it does not know what a projection is.

Surface roughly:
run(options: { source, destination, delete, copyLinks, modifyWindow, dryRun }) => Effect<RsyncReport, RsyncError>

Parse enough of the output to report what happened — files transferred, bytes, deletions — so a caller can build a ProjectionReport without re-statting the target. --info=stats2 or --itemize-changes are the candidates; pick one and say why.

Failure is a typed error carrying rsync's exit code and stderr. rsync's exit codes are meaningful (23 = partial transfer, 24 = vanished source files) and should not collapse into a generic failure.

## Acceptance Criteria

- Rsync service with a typed error carrying exit code and stderr
- Exercised against real directories in a temp dir: copies, --delete removes, --dry-run writes nothing
- A missing rsync binary fails with a clear typed error, not a crash
- Nothing in the service references projections or collections

## Outcome

`Rsync` (service + vocabulary) and `RsyncBinary` (the layer) in
`packages/targets`, mirroring the `ProjectionFs` / `NodeProjectionFs` split.

**It is not its own package.** The ticket tagged it `platform`, but targets is
its only consumer, and the rule that emptied `Iso8601` and `GameId` out of the
kernel applies here too: one consumer means it belongs to that module. Nothing
in it references a projection, so the day saves needs rsync it moves out intact.

**`--info=stats2`, not `--itemize-changes`.** stats2 reports created, deleted,
transferred and bytes sent as four numbers regardless of file count.
itemize-changes answers the same question with a line per entry — 200k lines to
re-derive totals rsync has already counted.

**Trailing slashes are not the caller's problem.** rsync's `src` vs `src/`
distinction is the usual way to bury a tree one level too deep; the service
always appends the slash and a test pins it.

**Exit codes are preserved and named**: 1 usage, 11 file-io, 23
partial-transfer, 24 vanished-source-files, anything else unknown. A missing
binary never reaches an exit code — it is a spawn `PlatformError` with reason
`NotFound`, mapped to `not-installed`.

**`unsupported-rsync`** covers an rsync too old for `--info=stats2`: the copy
happened, the totals cannot be read, and inventing a report would be worse than
failing.

Nine tests against real directories in a temp dir: copies, contents-not-folder,
idempotent rerun, `--delete` removes, no-delete preserves, `--dry-run` writes
nothing, `-L` dereferences, missing source carries exit code and stderr, missing
binary is typed. The last uses a stub spawner, since the binary's absence cannot
be staged through PATH from inside the process.
