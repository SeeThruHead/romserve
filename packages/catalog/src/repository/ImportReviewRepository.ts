import { Context, Effect, Layer, Option, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { GameId, Iso8601, Sha1, SystemSlug, TagString } from "../schema/primitives.ts"
import { ImportReview } from "../schema/rows.ts"
import type { ImportReviewItem } from "../schema/rows.ts"
import { span } from "../tracing.ts"
import { AbsolutePath } from "../values.ts"

const ProposedTags = Schema.fromJsonString(Schema.Array(TagString))

const ImportReviewRow = Schema.Struct({ ...ImportReview.fields, proposedTags: ProposedTags })
const ImportReviewWithSize = Schema.Struct({ ...ImportReviewRow.fields, sizeBytes: Schema.Number })

const ImportReviewInsert = Schema.Struct({
  sha1: Sha1,
  sourcePath: AbsolutePath,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedGameId: Schema.NullOr(GameId),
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
  readonly listUnmatched: () => Effect.Effect<
    ReadonlyArray<ImportReviewItem>,
    Schema.SchemaError | SqlError
  >
  readonly proposeMatch: (
    sha1: Sha1,
    gameId: GameId
  ) => Effect.Effect<ImportReviewItem, Schema.SchemaError | SqlError>
  readonly recordDecision: (decision: {
    readonly sha1: Sha1
    readonly proposedSystem: SystemSlug | null
    readonly proposedGameId: GameId | null
    readonly proposedTags: ReadonlyArray<TagString>
    readonly decision: "match" | "standalone" | "tag"
    readonly gameId: GameId | null
    readonly title: string | null
    readonly confirmedTags: ReadonlyArray<TagString>
    readonly decidedAt: Iso8601
  }) => Effect.Effect<void, Schema.SchemaError | SqlError>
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

      const listSchema = SqlSchema.findAll({
        Request: Schema.Void,
        Result: ImportReviewWithSize,
        execute: () =>
          sql`SELECT import_review.*, roms.size_bytes AS "sizeBytes"
          FROM import_review JOIN roms ON roms.sha1 = import_review.sha1 ORDER BY import_review.id`
      })
      const proposeSchema = SqlSchema.void({
        Request: Schema.Struct({ sha1: Sha1, gameId: GameId }),
        execute: ({ sha1, gameId }) =>
          sql`UPDATE import_review SET proposed_game_id = ${gameId} WHERE sha1 = ${sha1}`
      })
      const decisionSchema = SqlSchema.void({
        Request: Schema.Struct({
          sha1: Sha1,
          proposedSystem: Schema.NullOr(SystemSlug),
          proposedGameId: Schema.NullOr(GameId),
          proposedTags: ProposedTags,
          decision: Schema.Literals(["match", "standalone", "tag"]),
          gameId: Schema.NullOr(GameId),
          title: Schema.NullOr(Schema.String),
          confirmedTags: ProposedTags,
          decidedAt: Iso8601
        }),
        execute: (request) =>
          sql`INSERT INTO review_decisions
          (sha1, proposed_system, proposed_game_id, proposed_tags, decision, game_id, title, confirmed_tags, decided_at)
          VALUES (${request.sha1}, ${request.proposedSystem}, ${request.proposedGameId},
            ${request.proposedTags}, ${request.decision}, ${request.gameId}, ${request.title},
            ${request.confirmedTags}, ${request.decidedAt})`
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
        listUnmatched: Effect.fn("catalog/ImportReviewRepository.listUnmatched")(function*() {
          const rows = yield* listSchema(undefined)
          return rows.map((row) => ({
            id: row.id,
            sha1: row.sha1,
            sourcePath: row.sourcePath,
            proposedSystem: row.proposedSystem,
            proposedGameId: row.proposedGameId,
            proposedTags: row.proposedTags,
            discoveredAt: row.discoveredAt,
            filename: row.sourcePath.slice(row.sourcePath.lastIndexOf("/") + 1),
            parentFolder: row.sourcePath.slice(0, row.sourcePath.lastIndexOf("/")),
            sizeBytes: row.sizeBytes
          }))
        }),
        proposeMatch: (sha1, gameId) =>
          Effect.gen(function*() {
            yield* proposeSchema({ sha1, gameId })
            const found = yield* findBySha1Schema(sha1)
            if (Option.isNone(found)) return yield* Effect.die("review disappeared after proposal")
            const size = yield* sql<
              { sizeBytes: number }
            >`SELECT size_bytes AS "sizeBytes" FROM roms WHERE sha1 = ${sha1}`
            const sourcePath = found.value.sourcePath
            return {
              ...found.value,
              proposedGameId: gameId,
              filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
              parentFolder: sourcePath.slice(0, sourcePath.lastIndexOf("/")),
              sizeBytes: size[0]!.sizeBytes
            }
          }),
        recordDecision: span("catalog/ImportReviewRepository.recordDecision", decisionSchema),
        deleteBySha1: span("catalog/ImportReviewRepository.deleteBySha1", deleteBySha1Schema)
      }
    })
  )
}
