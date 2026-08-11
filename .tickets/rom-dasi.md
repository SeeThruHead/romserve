---
id: rom-dasi
status: open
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
  LinkSpec.sizeBytes: Schema.Number      -> ByteSize
  ProjectionReport.created/unchanged/removed: Schema.Number -> Count (non-negative int)
  FailedSpec.detail -> keep (free text)

targets/ProjectionWriter.ts
  ProjectionFailure.path: string   -> AbsolutePath
  project(path: string, ...) / reconcile(path: string, ...) -> AbsolutePath

targets/SymlinkProjection.ts
  SymlinkProjectionConfig.storeRoot: string -> AbsolutePath
  blobPath(storeRoot: string, sha1: string) -> AbsolutePath, Sha1
  linkOne(root: string, storeRoot: string, ...) — two AbsolutePaths adjacent in the signature, currently interchangeable; this is the exact bug class branding exists to prevent

workflows/ImportFlow.ts
  HashedFile.path: string        -> AbsolutePath
  ImportScanError.path: string   -> AbsolutePath

workflows/planProjection.ts
  PlannedCollision.name: string  -> RelativePath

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

