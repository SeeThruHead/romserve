import { Schema } from "effect"
import { AbsolutePath, Rating, RomFormat, TagOrigin, Year } from "../values.ts"
import { GameId, ImportReviewId, Iso8601, Sha1, SystemSlug, TagString } from "./primitives.ts"

/**
 * How a stored blob encodes the game. `raw` is the canonical dump itself; the
 * others wrap it, so the blob's own hash is not the game's identity.
 */
export const RomEncoding = Schema.Literals(["raw", "zip", "chd"])
export type RomEncoding = typeof RomEncoding.Type

const RomFields = {
  /** The blob's address in the CAS: sha1 of the bytes on disk. */
  sha1: Sha1,
  /** The game's identity: the hash the DAT publishes. Equal to sha1 when raw. */
  canonicalSha1: Sha1,
  encoding: RomEncoding,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  displayNameOverride: Schema.NullOr(Schema.String),
  part: Schema.NullOr(Schema.String),
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  format: Schema.NullOr(RomFormat)
}

/**
 * A rom is identified or it is not, and only one of those carries a game.
 * `ImportOutcome` has always said this; the row said it with a nullable column
 * and left "matched but with no game" representable.
 */
export const Rom = Schema.TaggedUnion({
  Identified: { ...RomFields, gameId: GameId },
  Unidentified: RomFields
})
export type Rom = typeof Rom.Type

/**
 * How it is stored. SQL has no union: one table, one nullable `game_id`. The
 * flatness stops at the repository, which decodes rows into `Rom`.
 */
export const RomRow = Schema.Struct({
  ...RomFields,
  gameId: Schema.NullOr(GameId)
})
export type RomRow = typeof RomRow.Type

/**
 * The two shapes meet here rather than in a Schema transformation: both
 * directions are total, and two obvious functions read better than a pair of
 * getters threading branded and unbranded forms past each other.
 */
export const romFromRow = ({ gameId, ...fields }: RomRow): Rom =>
  gameId === null
    ? { _tag: "Unidentified", ...fields }
    : { _tag: "Identified", ...fields, gameId }

const withoutTag = ({ _tag, ...fields }: Rom) => fields

export const rowFromRom = (rom: Rom): RomRow =>
  rom._tag === "Identified"
    ? { ...withoutTag(rom), gameId: rom.gameId }
    : { ...withoutTag(rom), gameId: null }

/**
 * A game is a title on a system. Both were nullable, which made a game with
 * neither representable and meaningless — and made every reader of `title`
 * invent its own fallback. Ratings stay nullable: unrated is a real state.
 */
export const Game = Schema.Struct({
  id: GameId,
  title: Schema.String.check(Schema.isMinLength(1)),
  system: SystemSlug,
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
  proposedGameId: Schema.NullOr(GameId),
  proposedTags: Schema.Array(TagString),
  discoveredAt: Iso8601
})
export type ImportReview = typeof ImportReview.Type

export const ImportReviewItem = Schema.Struct({
  ...ImportReview.fields,
  filename: Schema.String,
  parentFolder: Schema.String,
  sizeBytes: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
})
export type ImportReviewItem = typeof ImportReviewItem.Type
