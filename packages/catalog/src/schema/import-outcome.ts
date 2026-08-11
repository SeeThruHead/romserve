import { AbsolutePath } from "@romserve/kernel"
import { Schema } from "effect"
import { GameId, Sha1, SystemSlug, TagString } from "./primitives.ts"

export const Matched = Schema.TaggedStruct("Matched", {
  sha1: Sha1,
  gameId: GameId,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  tags: Schema.Array(TagString)
})
export type Matched = typeof Matched.Type

export const Unmatched = Schema.TaggedStruct("Unmatched", {
  sha1: Sha1,
  sourcePath: AbsolutePath,
  proposedSystem: Schema.NullOr(SystemSlug),
  proposedTags: Schema.Array(TagString)
})
export type Unmatched = typeof Unmatched.Type

export const ImportOutcome = Schema.Union([Matched, Unmatched])
export type ImportOutcome = typeof ImportOutcome.Type
