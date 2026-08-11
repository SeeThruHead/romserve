import { AbsolutePath } from "@romserve/kernel"
import { Context, Effect, Layer, type Option, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { ImportReviewId, Iso8601, Sha1, SystemSlug, TagString } from "../schema/primitives.ts"
import type { ImportReview } from "../schema/rows.ts"
import { span } from "../tracing.ts"

const ProposedTags = Schema.fromJsonString(Schema.Array(TagString))

const ImportReviewRow = Schema.Struct({
  id: ImportReviewId,
  sha1: Sha1,
  sourcePath: AbsolutePath,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: ProposedTags,
  discoveredAt: Iso8601
})

const ImportReviewInsert = Schema.Struct({
  sha1: Sha1,
  sourcePath: AbsolutePath,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: ProposedTags,
  discoveredAt: Iso8601
})

export class ImportReviewRepository extends Context.Service<ImportReviewRepository, {
  readonly insert: (
    row: Omit<ImportReview, "id">
  ) => Effect.Effect<ImportReview, Schema.SchemaError | SqlError>
  readonly findBySha1: (
    sha1: Sha1
  ) => Effect.Effect<Option.Option<ImportReview>, Schema.SchemaError | SqlError>
  readonly findBySourcePath: (
    path: string
  ) => Effect.Effect<Option.Option<ImportReview>, Schema.SchemaError | SqlError>
  readonly deleteBySha1: (sha1: Sha1) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/ImportReviewRepository") {
  static Default: Layer.Layer<ImportReviewRepository, never, Client.SqlClient> = Layer.effect(
    ImportReviewRepository
  )(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const insertSchema = SqlSchema.findOne({
        Request: ImportReviewInsert,
        Result: ImportReviewRow,
        execute: (request) => sql`INSERT INTO import_review ${sql.insert(request).returning("*")}`
      })

      const findBySha1Schema = SqlSchema.findOneOption({
        Request: Sha1,
        Result: ImportReviewRow,
        execute: (sha1) => sql`SELECT * FROM import_review WHERE sha1 = ${sha1}`
      })

      const findBySourcePathSchema = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: ImportReviewRow,
        execute: (path) => sql`SELECT * FROM import_review WHERE source_path = ${path}`
      })

      const deleteBySha1Schema = SqlSchema.void({
        Request: Sha1,
        execute: (sha1) => sql`DELETE FROM import_review WHERE sha1 = ${sha1}`
      })

      return {
        insert: (row) => insertSchema(row).pipe(Effect.catchTag("NoSuchElementError", Effect.die)),
        findBySha1: span("catalog/ImportReviewRepository.findBySha1", findBySha1Schema),
        findBySourcePath: span(
          "catalog/ImportReviewRepository.findBySourcePath",
          findBySourcePathSchema
        ),
        deleteBySha1: span("catalog/ImportReviewRepository.deleteBySha1", deleteBySha1Schema)
      }
    })
  )
}
