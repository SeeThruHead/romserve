import { Schema } from "effect"
import * as Rpc from "effect/unstable/rpc/Rpc"
import * as RpcGroup from "effect/unstable/rpc/RpcGroup"

import {
  AbsolutePath,
  CatalogEntry,
  Crc32,
  DatCatalogError,
  DatFileSchema,
  DatGameSchema,
  DatName,
  DatRomSchema,
  GameId,
  ImportOutcome,
  ImportReviewId,
  Iso8601,
  Md5,
  Sha1,
  SystemSlug,
  TagString
} from "@romserve/catalog"
import {
  CollectionId,
  CollectionNotFound,
  LibraryEntry,
  MaterializedCollectionRow,
  SmartCollectionRow,
  VirtualCollectionRow
} from "@romserve/collections"
import { LinkSpec, ProjectionReport, ProjectionWriteError } from "@romserve/projection"
import { HasherError } from "@romserve/store"

export {
  AbsolutePath,
  CatalogEntry,
  Crc32,
  DatFileSchema,
  DatGameSchema,
  DatName,
  DatRomSchema,
  GameId,
  ImportOutcome,
  ImportReviewId,
  Iso8601,
  Md5,
  Sha1,
  SystemSlug,
  TagString
}
export {
  CollectionId,
  CollectionNotFound,
  LibraryEntry,
  MaterializedCollectionRow,
  SmartCollectionRow,
  VirtualCollectionRow
}
export { LinkSpec, ProjectionReport }

export const JobId = Schema.String
  .check(Schema.isMinLength(1))
  .pipe(Schema.brand("JobId"))
export type JobId = typeof JobId.Type

export const JobProgress = Schema.Struct({
  completed: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  total: Schema.NullOr(Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))),
  phase: Schema.Literals(["scanning", "hashing", "storing", "persisting"])
})
export type JobProgress = typeof JobProgress.Type

export const ImportJob = Schema.Struct({ id: JobId })
export type ImportJob = typeof ImportJob.Type

export const ImportStatus = Schema.TaggedUnion({
  Queued: {},
  Running: { progress: JobProgress },
  Completed: { imported: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)) },
  Failed: { error: Schema.String }
})
export type ImportStatus = typeof ImportStatus.Type

export { DatCatalogError, HasherError, ProjectionWriteError }

export class ReviewNotFound extends Schema.TaggedError<ReviewNotFound>()("ReviewNotFound", {
  sha1: Sha1
}) {}

export const RpcError = Schema.Union([
  DatCatalogError,
  HasherError,
  ProjectionWriteError,
  CollectionNotFound,
  ReviewNotFound
])
export type RpcError = typeof RpcError.Type

const Digests = Schema.Struct({
  sha1: Sha1,
  crc32: Crc32,
  md5: Md5
})

const DatMatch = Schema.Struct({
  game: DatGameSchema,
  rom: DatRomSchema,
  datName: DatName
})

const ReviewItem = Schema.Struct({
  id: ImportReviewId,
  sha1: Sha1,
  sourcePath: AbsolutePath,
  filename: Schema.String,
  parentFolder: Schema.String,
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: Schema.Array(TagString),
  discoveredAt: Iso8601
})
export type ReviewItem = typeof ReviewItem.Type

const ReviewList = Schema.Array(ReviewItem)
const CatalogEntryList = Schema.Array(CatalogEntry)
const CollectionList = Schema.Array(SmartCollectionRow)
const Resolution = Schema.Struct({
  entries: Schema.Array(LibraryEntry),
  dropped: Schema.Array(
    Schema.Struct({ entry: LibraryEntry, reason: Schema.Literal("over-budget") })
  )
})
const ProjectionPreview = Schema.Struct({
  collectionId: CollectionId,
  path: Schema.String,
  resolved: Schema.Number,
  dropped: Schema.Array(
    Schema.Struct({ entry: LibraryEntry, reason: Schema.Literal("over-budget") })
  ),
  plan: Schema.Struct({
    specs: Schema.Array(LinkSpec),
    skipped: Schema.Array(Schema.Struct({
      entry: LibraryEntry,
      reason: Schema.Literals(["format-not-allowed", "conversion-declined"]),
      detail: Schema.String
    })),
    collisions: Schema.Array(
      Schema.Struct({ name: Schema.String, titles: Schema.Array(Schema.String) })
    )
  })
})
const ProjectionResult = Schema.Struct({
  collectionId: CollectionId,
  path: Schema.String,
  resolved: Schema.Number,
  report: ProjectionReport,
  skipped: ProjectionPreview.fields.plan.fields.skipped,
  dropped: ProjectionPreview.fields.dropped,
  collisions: ProjectionPreview.fields.plan.fields.collisions
})

export const Import = RpcGroup.make(
  Rpc.make("importDirectory", {
    payload: { path: Schema.String },
    success: ImportJob,
    error: RpcError
  }),
  Rpc.make("importStatus", {
    payload: { id: JobId },
    success: ImportStatus,
    error: RpcError
  })
)

export const Catalog = RpcGroup.make(
  Rpc.make("identify", {
    payload: Digests,
    success: Schema.NullOr(DatMatch),
    error: DatCatalogError
  }),
  Rpc.make("entries", { success: CatalogEntryList, error: RpcError }),
  Rpc.make("systems", { success: Schema.Array(DatName), error: DatCatalogError })
)

export const Review = RpcGroup.make(
  Rpc.make("listUnmatched", { success: ReviewList, error: RpcError }),
  Rpc.make("proposeMatch", {
    payload: { sha1: Sha1, gameId: GameId },
    success: ReviewItem,
    error: RpcError
  }),
  Rpc.make("confirmMatch", {
    payload: { sha1: Sha1, gameId: GameId, tags: Schema.Array(TagString) },
    success: Schema.Void,
    error: RpcError
  }),
  Rpc.make("confirmStandalone", {
    payload: { sha1: Sha1, title: Schema.String, tags: Schema.Array(TagString) },
    success: Schema.Void,
    error: RpcError
  }),
  Rpc.make("tag", {
    payload: { sha1: Sha1, tags: Schema.Array(TagString) },
    success: Schema.Void,
    error: RpcError
  })
)

export const Collections = RpcGroup.make(
  Rpc.make("list", { success: CollectionList, error: RpcError }),
  Rpc.make("get", {
    payload: { id: CollectionId },
    success: Schema.NullOr(SmartCollectionRow),
    error: RpcError
  }),
  Rpc.make("create", {
    payload: { collection: SmartCollectionRow },
    success: Schema.Void,
    error: RpcError
  }),
  Rpc.make("update", {
    payload: { collection: SmartCollectionRow },
    success: Schema.Void,
    error: RpcError
  }),
  Rpc.make("resolve", { payload: { id: CollectionId }, success: Resolution, error: RpcError })
)

export const Projection = RpcGroup.make(
  Rpc.make("preview", {
    payload: { id: CollectionId },
    success: ProjectionPreview,
    error: RpcError
  }),
  Rpc.make("project", {
    payload: { id: CollectionId },
    success: ProjectionResult,
    error: RpcError
  }),
  Rpc.make("reconcile", {
    payload: { path: Schema.String, desired: Schema.Array(LinkSpec) },
    success: ProjectionReport,
    error: ProjectionWriteError
  })
)

export const RomserveRpcs = Import.merge(Catalog, Review, Collections, Projection)
