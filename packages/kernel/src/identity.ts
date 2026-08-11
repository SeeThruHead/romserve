import { Schema } from "effect"

export const SystemSlug = Schema.String
  .check(Schema.isPattern(/^[a-z0-9]{2,20}$/))
  .pipe(Schema.brand("SystemSlug"))
export type SystemSlug = typeof SystemSlug.Type

export const Region = Schema.String
  .check(Schema.isPattern(/^[a-z]{2,12}$/))
  .pipe(Schema.brand("Region"))
export type Region = typeof Region.Type

export const TagString = Schema.String
  .check(Schema.isPattern(/^[a-z]+:[a-z0-9_-]+$/))
  .pipe(Schema.brand("TagString"))
export type TagString = typeof TagString.Type

export const TagOrigin = Schema.Literals(["dat", "inference", "user", "igdb", "moby"])
export type TagOrigin = typeof TagOrigin.Type

export const Iso8601 = Schema.String
  .check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/))
  .pipe(Schema.brand("Iso8601"))
export type Iso8601 = typeof Iso8601.Type
