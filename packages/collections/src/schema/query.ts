import { ByteSize, Count, Rating } from "@romserve/kernel"
import { Schema } from "effect"
import { CollectionId, SystemSlug, TagString } from "./primitives.ts"

export const RatingSource = Schema.Literals(["igdb", "moby", "user"])
export type RatingSource = typeof RatingSource.Type

const LibraryStatus = Schema.Literals([
  "want_to_play",
  "playing",
  "finished",
  "abandoned",
  "thumbs_down"
])

export const Filter = Schema.TaggedUnion({
  System: { systems: Schema.Array(SystemSlug) },
  Tag: { tags: Schema.Array(TagString), mode: Schema.Literals(["all", "any"]) },
  Rating: {
    source: RatingSource,
    min: Schema.NullOr(Rating),
    max: Schema.NullOr(Rating)
  },
  LibraryStatus: { statuses: Schema.Array(LibraryStatus) },
  Favorited: { value: Schema.Boolean },
  NotIn: { collectionId: CollectionId }
})
export type Filter = typeof Filter.Type

const TopNFields = { n: Count, perSystem: Schema.Boolean }
const ShuffleFields = { keepPinned: Schema.Boolean }

/** Operators available to any collection. Fit is absent: a size budget is
 * meaningless where the projection consumes no space. */
export const SizelessOperator = Schema.TaggedUnion({
  TopN: TopNFields,
  Shuffle: ShuffleFields
})
export type SizelessOperator = typeof SizelessOperator.Type

export const Operator = Schema.TaggedUnion({
  TopN: TopNFields,
  Fit: { bytes: ByteSize },
  Shuffle: ShuffleFields
})
export type Operator = typeof Operator.Type

export const VirtualQuery = Schema.Struct({
  filters: Schema.Array(Filter),
  operators: Schema.Array(SizelessOperator)
})
export type VirtualQuery = typeof VirtualQuery.Type

export const MaterializedQuery = Schema.Struct({
  filters: Schema.Array(Filter),
  operators: Schema.Array(Operator)
})
export type MaterializedQuery = typeof MaterializedQuery.Type

export const QueryNode = Schema.Union([VirtualQuery, MaterializedQuery])
export type QueryNode = VirtualQuery | MaterializedQuery

export const referencedCollections = (query: QueryNode): ReadonlyArray<CollectionId> =>
  query.filters.flatMap((filter) => filter._tag === "NotIn" ? [filter.collectionId] : [])
