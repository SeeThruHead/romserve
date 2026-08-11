---
id: rom-dasi
status: closed
deps: [rom-p314]
links: []
created: 2026-08-11T02:09:01Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [targets]
---

# Primitives: targets, workflows, cli

## Design

targets/schema/projection.ts
LinkSpec.name: String.check(minLength) -> RelativePath (it is a path relative to the target root, not a name)
LinkSpec.sha1: String.check(/^[a-f0-9]{40}$/) -> Sha1 — DELETE the duplicated regex, third copy in the repo
LinkSpec.sizeBytes: Schema.Number -> ByteSize
ProjectionReport.created/unchanged/removed: Schema.Number -> Count (non-negative int)
FailedSpec.detail -> keep (free text)

targets/ProjectionWriter.ts
ProjectionFailure.path: string -> AbsolutePath
project(path: string, ...) / reconcile(path: string, ...) -> AbsolutePath

targets/SymlinkProjection.ts
SymlinkProjectionConfig.storeRoot: string -> AbsolutePath
blobPath(storeRoot: string, sha1: string) -> AbsolutePath, Sha1
linkOne(root: string, storeRoot: string, ...) — two AbsolutePaths adjacent in the signature, currently interchangeable; this is the exact bug class branding exists to prevent

workflows/ImportFlow.ts
HashedFile.path: string -> AbsolutePath
ImportScanError.path: string -> AbsolutePath

workflows/planProjection.ts
PlannedCollision.name: string -> RelativePath

workflows/ProjectCollectionFlow.ts
ProjectionOutcome.path: string -> AbsolutePath
ProjectionOutcome.resolved: number -> Count

apps/cli/commands/import.ts
PersistentImportConfig.storeRoot/db/catalogDir: string -> AbsolutePath (three adjacent, mutually swappable strings)
ImportPlan fields -> covered by the ImportPlan illegal-states ticket

apps/cli/platform/telemetry.ts
endpoint: string -> Url

## Acceptance Criteria

- The SHA1 regex exists in exactly one file repo-wide
- A store root cannot be passed where a target root or relative name is expected
- Full suite green

## Findings

- **The third copy of the SHA1 regex is gone.** `LinkSpec.sha1` was validating
  with its own inline `/^[a-f0-9]{40}$/` and no brand — catching malformed input
  but leaving a validated string indistinguishable from any other string. It is
  now `Sha1` from kernel, and the regex exists in exactly one file repo-wide.
- **`LinkSpec.name` is a `RelativePath`.** It was called a "name" but holds a
  path relative to the target root, separators and all. The type now says so, and
  an `AbsolutePath` cannot be passed where one belongs.
- **`SymlinkProjection.linkOne` took two adjacent `string` paths** — the target
  root and the store root — mutually swappable with no complaint from the
  compiler. This is the exact bug class the ticket exists to close.
- **`PersistentImportConfig` held three adjacent path strings** (`storeRoot`,
  `db`, `catalogDir`). Any two could be transposed silently.
- Projection counts are `Count`, sizes are `ByteSize`.
