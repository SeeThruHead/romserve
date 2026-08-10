import { Schema } from "effect"

export const CollectionId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("CollectionId"))
export type CollectionId = typeof CollectionId.Type

export const Materialization = Schema.Literals(["virtual", "materialized"])
export type Materialization = typeof Materialization.Type

export const SystemSlug = Schema.String.check(Schema.isPattern(/^[a-z0-9]+$/))
export type SystemSlug = typeof SystemSlug.Type

export const TagString = Schema.String.check(Schema.isPattern(/^[a-z]+:[a-z0-9_-]+$/))
export type TagString = typeof TagString.Type

export const Seed = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
export type Seed = typeof Seed.Type
