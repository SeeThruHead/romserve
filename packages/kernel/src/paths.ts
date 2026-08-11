import { Schema } from "effect"

export const AbsolutePath = Schema.String
  .check(Schema.isPattern(/^\//))
  .pipe(Schema.brand("AbsolutePath"))
export type AbsolutePath = typeof AbsolutePath.Type

export const RelativePath = Schema.String
  .check(Schema.isMinLength(1), Schema.isPattern(/^[^/]/))
  .pipe(Schema.brand("RelativePath"))
export type RelativePath = typeof RelativePath.Type

export const RomFormat = Schema.String
  .check(Schema.isPattern(/^[a-z0-9]{1,10}$/))
  .pipe(Schema.brand("RomFormat"))
export type RomFormat = typeof RomFormat.Type

export const PathTemplate = Schema.String
  .check(Schema.isMinLength(1))
  .pipe(Schema.brand("PathTemplate"))
export type PathTemplate = typeof PathTemplate.Type
