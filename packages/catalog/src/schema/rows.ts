import { AbsolutePath, Iso8601, Rating, RomFormat, TagOrigin, Year } from "@romserve/kernel"
import { Schema } from "effect"
import { GameId, ImportReviewId, Sha1, SystemSlug, TagString } from "./primitives.ts"

export const Rom = Schema.Struct({
  sha1: Sha1,
  gameId: Schema.NullOr(GameId),
  system: SystemSlug,
  sourcePath: AbsolutePath,
  displayNameOverride: Schema.NullOr(Schema.String),
  part: Schema.NullOr(Schema.String),
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  format: Schema.NullOr(RomFormat)
})
export type Rom = typeof Rom.Type

export const Game = Schema.Struct({
  id: GameId,
  title: Schema.NullOr(Schema.String),
  system: Schema.NullOr(SystemSlug),
  year: Schema.NullOr(Year),
  ratingIgdb: Schema.NullOr(Rating),
  ratingMoby: Schema.NullOr(Rating),
  ratingUser: Schema.NullOr(Rating)
})
export type Game = typeof Game.Type

export type { TagOrigin }

export const RomTag = Schema.Struct({
  sha1: Sha1,
  tag: TagString,
  origin: Schema.NullOr(TagOrigin)
})
export type RomTag = typeof RomTag.Type

export const GameTag = Schema.Struct({
  gameId: GameId,
  tag: TagString,
  origin: Schema.NullOr(TagOrigin)
})
export type GameTag = typeof GameTag.Type

export const ImportReview = Schema.Struct({
  id: ImportReviewId,
  sha1: Sha1,
  sourcePath: AbsolutePath,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: Schema.Array(TagString),
  discoveredAt: Iso8601
})
export type ImportReview = typeof ImportReview.Type
