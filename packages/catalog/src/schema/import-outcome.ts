import { AbsolutePath, ByteSize } from "@romserve/kernel"
import { Schema } from "effect"
import { GameId, Sha1, SystemSlug, TagString } from "./primitives.ts"

export const Matched = Schema.TaggedStruct("Matched", {
  sha1: Sha1,
  gameId: GameId,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  sizeBytes: ByteSize,
  tags: Schema.Array(TagString)
})
export type Matched = typeof Matched.Type

/**
 * Unmatched means no DAT recognised the file, not that we have no idea what it
 * is. The system comes from the import — the source directory or `--system` —
 * so it is known either way, and the rom belongs in the catalog either way.
 */
export const Unmatched = Schema.TaggedStruct("Unmatched", {
  sha1: Sha1,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  sizeBytes: ByteSize,
  proposedTags: Schema.Array(TagString)
})
export type Unmatched = typeof Unmatched.Type

export const ImportOutcome = Schema.Union([Matched, Unmatched])
export type ImportOutcome = typeof ImportOutcome.Type
