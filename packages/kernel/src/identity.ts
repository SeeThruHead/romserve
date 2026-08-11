import { Schema } from "effect"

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
