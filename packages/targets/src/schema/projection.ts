import { Schema } from "effect"

export const LinkSpec = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1)),
  sha1: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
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
  created: Schema.Number,
  unchanged: Schema.Number,
  removed: Schema.Number,
  failed: Schema.Array(FailedSpec)
})
export type ProjectionReport = typeof ProjectionReport.Type

export const emptyReport: ProjectionReport = {
  created: 0,
  unchanged: 0,
  removed: 0,
  failed: []
}

export const mergeReports = (
  a: ProjectionReport,
  b: ProjectionReport
): ProjectionReport => ({
  created: a.created + b.created,
  unchanged: a.unchanged + b.unchanged,
  removed: a.removed + b.removed,
  failed: [...a.failed, ...b.failed]
})
