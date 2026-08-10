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

export const Candidate = Schema.Struct({
  sha1: Schema.String,
  gameId: Schema.NullOr(Schema.Number),
  system: SystemSlug,
  title: Schema.String,
  format: Schema.String,
  region: Schema.NullOr(Schema.String),
  sizeBytes: Schema.Number,
  ratingIgdb: Schema.NullOr(Schema.Number),
  ratingMoby: Schema.NullOr(Schema.Number),
  ratingUser: Schema.NullOr(Schema.Number),
  tags: Schema.Array(TagString),
  favorited: Schema.Boolean,
  status: Schema.NullOr(LibraryStatus)
})
export type Candidate = typeof Candidate.Type
