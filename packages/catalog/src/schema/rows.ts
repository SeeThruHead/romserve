import { Schema } from "effect"
import { GameId, Sha1, SystemSlug, TagString } from "./primitives.ts"

export const Rom = Schema.Struct({
  sha1: Sha1,
  gameId: Schema.NullOr(GameId),
  system: SystemSlug,
  sourcePath: Schema.String,
  displayNameOverride: Schema.NullOr(Schema.String),
  part: Schema.NullOr(Schema.String),
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  format: Schema.String,
})
export type Rom = typeof Rom.Type

export const Game = Schema.Struct({
  id: GameId,
  title: Schema.NullOr(Schema.String),
  system: Schema.NullOr(SystemSlug),
  year: Schema.NullOr(Schema.Number.check(Schema.isInt())),
  ratingIgdb: Schema.NullOr(Schema.Number),
  ratingMoby: Schema.NullOr(Schema.Number),
  ratingUser: Schema.NullOr(Schema.Number.check(Schema.isInt())),
})
export type Game = typeof Game.Type

export const TagOrigin = Schema.Literals(["dat", "inference", "user", "igdb", "moby"])
export type TagOrigin = typeof TagOrigin.Type

export const RomTag = Schema.Struct({
  sha1: Sha1,
  tag: TagString,
  origin: Schema.NullOr(TagOrigin),
})
export type RomTag = typeof RomTag.Type

export const GameTag = Schema.Struct({
  gameId: GameId,
  tag: TagString,
  origin: Schema.NullOr(TagOrigin),
})
export type GameTag = typeof GameTag.Type

export const ImportReview = Schema.Struct({
  id: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
  sha1: Sha1,
  sourcePath: Schema.String,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: Schema.Array(TagString),
  discoveredAt: Schema.String,
})
export type ImportReview = typeof ImportReview.Type
