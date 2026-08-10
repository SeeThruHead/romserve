---
id: rom-htoz
status: open
deps: [rom-1u9l]
links: []
created: 2026-08-09T20:16:32Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---
# ProjectionWriter service interface

The batch-oriented writer interface both materialization modes satisfy. One fiber per call, never per file. VISION §2, Key Decisions (Effect granularity).

## Design

class ProjectionWriter extends Effect.Service — methods take a batch:

  project(path, specs: ReadonlyArray<LinkSpec>) => Effect<ProjectionReport, ProjectionFailure>
  reconcile(path, desired: ReadonlyArray<LinkSpec>) => Effect<ProjectionReport, ProjectionFailure>

LinkSpec = { name: string, sha1: string, sizeBytes: number }

Partial failure is DATA, not an error: ProjectionReport = { created, unchanged, removed, failed: Array<{spec, reason}> }. The error channel is reserved for fatal conditions only (path unwritable, disk full). A single bad filename must never abort the other 199,999 entries.

Chunk internally at ~5k so long runs emit progress and can be interrupted — ~40 fibers for 200k items, not 200,000.

Rendered-name collisions (two ROMs whose filenameTemplate produces the same string) must be detected in memory BEFORE writing and reported in failed[]. Otherwise the projection silently loses games.

This ticket is the interface + shared helpers only. The two layers are separate tickets.

## Acceptance Criteria

- ProjectionWriter Service with project + reconcile, Schema-typed
- ProjectionReport / ProjectionFailure Schemas
- Collision detection helper with tests (two specs, same rendered name -> both reported, neither written)
- Chunking is internal and not observable in the interface
- A test-only in-memory layer for use by orchestrator tests

