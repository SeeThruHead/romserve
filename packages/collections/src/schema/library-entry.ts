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

/**
 * One slot per source, rather than three parallel fields named after their
 * sources. A rating is looked up by source everywhere it is used, and three
 * fields made that a chain of comparisons. `null` is unrated, which is a
 * different thing from rated zero.
 */
export const Ratings = Schema.Struct({
  igdb: Schema.NullOr(Rating),
  moby: Schema.NullOr(Rating),
  user: Schema.NullOr(Rating)
})
export type Ratings = typeof Ratings.Type

export const noRatings: Ratings = { igdb: null, moby: null, user: null }

export const LibraryEntry = Schema.Struct({
  sha1: Sha1,
  system: SystemSlug,
  title: Schema.String,
  format: Schema.NullOr(RomFormat),
  region: Schema.NullOr(Region),
  sizeBytes: ByteSize,
  ratings: Ratings,
  tags: Schema.Array(TagString),
  favorited: Schema.Boolean,
  status: Schema.NullOr(LibraryStatus)
})
export type LibraryEntry = typeof LibraryEntry.Type
