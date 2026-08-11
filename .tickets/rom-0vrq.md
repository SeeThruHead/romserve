---
id: rom-0vrq
status: open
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

