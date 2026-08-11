import { ByteSize, Count, RelativePath, Sha1 } from "@romserve/kernel"
import { Schema } from "effect"

export const LinkSpec = Schema.Struct({
  name: RelativePath,
  sha1: Sha1,
  sizeBytes: ByteSize
})
export type LinkSpec = typeof LinkSpec.Type

export const FailureReason = Schema.Literals([
  "name-collision",
  "blob-missing",
  "illegal-name",
  "occupied-by-real-file",
  "write-failed"
])
export type FailureReason = typeof FailureReason.Type

export const FailedSpec = Schema.Struct({
  spec: LinkSpec,
  reason: FailureReason,
  detail: Schema.String
})
export type FailedSpec = typeof FailedSpec.Type

export const ProjectionReport = Schema.Struct({
  created: Count,
  unchanged: Count,
  removed: Count,
  failed: Schema.Array(FailedSpec)
})
export type ProjectionReport = typeof ProjectionReport.Type

export const emptyReport: ProjectionReport = {
  created: Count.make(0),
  unchanged: Count.make(0),
  removed: Count.make(0),
  failed: []
}

export const mergeReports = (
  a: ProjectionReport,
  b: ProjectionReport
): ProjectionReport => ({
  created: Count.make(a.created + b.created),
  unchanged: Count.make(a.unchanged + b.unchanged),
  removed: Count.make(a.removed + b.removed),
  failed: [...a.failed, ...b.failed]
})
