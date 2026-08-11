import { Schema } from "effect"

export { Sha1, SystemSlug, TagString } from "@romserve/kernel"

export const Iso8601 = Schema.String
  .check(
    Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/)
  )
  .pipe(Schema.brand("Iso8601"))
export type Iso8601 = typeof Iso8601.Type

export const GameId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("GameId"))
export type GameId = typeof GameId.Type

export const ImportReviewId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("ImportReviewId"))
export type ImportReviewId = typeof ImportReviewId.Type
