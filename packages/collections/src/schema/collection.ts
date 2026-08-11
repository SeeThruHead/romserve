import { AbsolutePath, SystemSlug, Weight } from "@romserve/kernel"
import { Schema } from "effect"
import { Layout } from "./layout.ts"
import { CollectionId, Seed } from "./primitives.ts"
import { MaterializedQuery, VirtualQuery } from "./query.ts"

// Partial: a collection weights the handful of systems it cares about, not all
// 144. The key type stays closed, so a typo is still a compile error.
const Weights = Schema.Record(SystemSlug, Schema.optionalKey(Weight))

const Common = {
  id: CollectionId,
  name: Schema.String.check(Schema.isMinLength(1)),
  sourceId: Schema.NullOr(CollectionId),
  layout: Layout,
  path: AbsolutePath,
  seed: Seed,
  systemWeights: Weights,
  genreWeights: Weights
}

const JsonColumns = {
  layout: Schema.fromJsonString(Layout),
  systemWeights: Schema.fromJsonString(Weights),
  genreWeights: Schema.fromJsonString(Weights)
}

export const VirtualCollection = Schema.Struct({
  ...Common,
  materialization: Schema.Literal("virtual"),
  query: VirtualQuery
})
export type VirtualCollection = typeof VirtualCollection.Type

export const MaterializedCollection = Schema.Struct({
  ...Common,
  materialization: Schema.Literal("materialized"),
  query: MaterializedQuery
})
export type MaterializedCollection = typeof MaterializedCollection.Type

export const SmartCollection = Schema.Union([VirtualCollection, MaterializedCollection])
export type SmartCollection = VirtualCollection | MaterializedCollection

export const VirtualCollectionRow = Schema.Struct({
  ...Common,
  ...JsonColumns,
  materialization: Schema.Literal("virtual"),
  query: Schema.fromJsonString(VirtualQuery)
})

export type VirtualCollectionRow = typeof VirtualCollectionRow.Type

export const MaterializedCollectionRow = Schema.Struct({
  ...Common,
  ...JsonColumns,
  materialization: Schema.Literal("materialized"),
  query: Schema.fromJsonString(MaterializedQuery)
})

export type MaterializedCollectionRow = typeof MaterializedCollectionRow.Type

export const SmartCollectionRow = Schema.Union([
  VirtualCollectionRow,
  MaterializedCollectionRow
])
export type SmartCollectionRow = typeof SmartCollectionRow.Type
