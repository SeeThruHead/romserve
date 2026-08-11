import { AbsolutePath, SystemSlug, Weight } from "@romserve/kernel"
import { Schema } from "effect"
import { Layout } from "./layout.ts"
import { CollectionId, Materialization, Seed } from "./primitives.ts"
import { hasFit, QueryNode } from "./query.ts"

const Weights = Schema.Record(SystemSlug, Weight)

const Fields = {
  id: CollectionId,
  name: Schema.String.check(Schema.isMinLength(1)),
  query: QueryNode,
  sourceId: Schema.NullOr(CollectionId),
  layout: Layout,
  path: AbsolutePath,
  materialization: Materialization,
  seed: Seed,
  systemWeights: Weights,
  genreWeights: Weights
}

const queryOf = (value: unknown): QueryNode | undefined => {
  if (typeof value === "string") {
    try {
      return queryOf(JSON.parse(value))
    } catch {
      return undefined
    }
  }
  return typeof value === "object" && value !== null &&
      Array.isArray((value as QueryNode).operators)
    ? value as QueryNode
    : undefined
}

const fitOnlyWhenMaterialized = Schema.makeFilter<{
  readonly materialization: Materialization
  readonly query: unknown
}>((collection) => {
  if (collection.materialization !== "virtual") return undefined
  const query = queryOf(collection.query)
  return query !== undefined && hasFit(query)
    ? "a Fit(bytes) operator is meaningless on a virtual collection — symlinks consume no space"
    : undefined
})

export const SmartCollection = Schema.Struct(Fields).check(fitOnlyWhenMaterialized)
export type SmartCollection = typeof SmartCollection.Type

export const SmartCollectionRow = Schema.Struct({
  ...Fields,
  query: Schema.fromJsonString(QueryNode),
  layout: Schema.fromJsonString(Layout),
  systemWeights: Schema.fromJsonString(Weights),
  genreWeights: Schema.fromJsonString(Weights)
}).check(fitOnlyWhenMaterialized)
export type SmartCollectionRow = typeof SmartCollectionRow.Type
