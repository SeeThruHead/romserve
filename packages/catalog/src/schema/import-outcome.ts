import { AbsolutePath, ByteSize } from "@romserve/kernel"
import { Schema } from "effect"
import { Sha1, SystemSlug, TagString } from "./primitives.ts"
import { RomEncoding } from "./rows.ts"

/**
 * A DAT recognised the file and gave us the name it publishes for it.
 *
 * There is no gameId here. Being identified by a DAT and being linked to a game
 * row are different facts: the first is what a hash lookup answers, the second
 * needs game-level metadata — year, ratings, multi-disc grouping — that no
 * workflow produces yet. Carrying a gameId that points at nothing was worse
 * than not carrying one.
 */
export const Matched = Schema.TaggedStruct("Matched", {
  sha1: Sha1,
  /** What the DAT identified: the game's hash, not necessarily the blob's. */
  canonicalSha1: Sha1,
  encoding: RomEncoding,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  sizeBytes: ByteSize,
  /** What the DAT calls this game, e.g. "Blazing Lazers (USA)". */
  canonicalName: Schema.String.check(Schema.isMinLength(1)),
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
  /** Nothing identified it, so the blob's own hash is the best identity we have. */
  canonicalSha1: Sha1,
  encoding: RomEncoding,
  system: SystemSlug,
  sourcePath: AbsolutePath,
  sizeBytes: ByteSize,
  proposedTags: Schema.Array(TagString)
})
export type Unmatched = typeof Unmatched.Type

export const ImportOutcome = Schema.Union([Matched, Unmatched])
export type ImportOutcome = typeof ImportOutcome.Type
