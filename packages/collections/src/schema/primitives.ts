import { Schema } from "effect"

export { Seed, SystemSlug, TagString } from "@romserve/kernel"

export const CollectionId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("CollectionId"))
export type CollectionId = typeof CollectionId.Type

export const Materialization = Schema.Literals(["virtual", "materialized"])
export type Materialization = typeof Materialization.Type
