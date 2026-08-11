import { ByteSize, Rating, Region, RomFormat, Sha1 } from "@romserve/kernel"
import { Schema } from "effect"
import { SystemSlug, TagString } from "./primitives.ts"

export const LibraryStatus = Schema.Literals([
  "want_to_play",
  "playing",
  "finished",
  "abandoned",
  "thumbs_down"
])
export type LibraryStatus = typeof LibraryStatus.Type

export const LibraryEntry = Schema.Struct({
  sha1: Sha1,
  system: SystemSlug,
  title: Schema.String,
  format: Schema.NullOr(RomFormat),
  region: Schema.NullOr(Region),
  sizeBytes: ByteSize,
  ratingIgdb: Schema.NullOr(Rating),
  ratingMoby: Schema.NullOr(Rating),
  ratingUser: Schema.NullOr(Rating),
  tags: Schema.Array(TagString),
  favorited: Schema.Boolean,
  status: Schema.NullOr(LibraryStatus)
})
export type LibraryEntry = typeof LibraryEntry.Type
