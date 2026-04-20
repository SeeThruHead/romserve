import { Schema } from "effect"

export const Sha1 = Schema.String
  .check(Schema.isPattern(/^[a-f0-9]{40}$/))
  .pipe(Schema.brand("Sha1"))
export type Sha1 = typeof Sha1.Type

export const GameId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("GameId"))
export type GameId = typeof GameId.Type

export const SystemSlug = Schema.Literals([
  "nes",
  "snes",
  "gb",
  "gbc",
  "gba",
  "genesis",
])
export type SystemSlug = typeof SystemSlug.Type

export const TagString = Schema.String
  .check(Schema.isPattern(/^[a-z]+:[a-z0-9_-]+$/))
  .pipe(Schema.brand("TagString"))
export type TagString = typeof TagString.Type
