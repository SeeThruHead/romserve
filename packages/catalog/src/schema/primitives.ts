import { Schema } from "effect"

export { Sha1, SystemSlug, TagString } from "@romserve/kernel"

export const GameId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("GameId"))
export type GameId = typeof GameId.Type

export const ImportReviewId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("ImportReviewId"))
export type ImportReviewId = typeof ImportReviewId.Type
