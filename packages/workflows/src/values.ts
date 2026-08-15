import { Schema } from "effect"

const hex = (length: number) => new RegExp(`^[a-f0-9]{${length}}$`)

/**
 * This module's own value types.
 *
 * Deliberately not shared. A type imported from another module is that module's
 * model, and two modules that share a model cannot be versioned, rewritten or
 * deployed apart. These happen to agree with their neighbours' today; nothing
 * keeps them in step, and nothing needs to — data crossing a boundary is
 * converted by the orchestrator.
 */

export const Sha1 = Schema.String
  .check(Schema.isPattern(hex(40)))
  .pipe(Schema.brand("Sha1"))
export type Sha1 = typeof Sha1.Type

export const Crc32 = Schema.String
  .check(Schema.isPattern(hex(8)))
  .pipe(Schema.brand("Crc32"))
export type Crc32 = typeof Crc32.Type

export const Md5 = Schema.String
  .check(Schema.isPattern(hex(32)))
  .pipe(Schema.brand("Md5"))
export type Md5 = typeof Md5.Type

export const ByteSize = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("ByteSize"))
export type ByteSize = typeof ByteSize.Type

export const AbsolutePath = Schema.String
  .check(Schema.isPattern(/^\//))
  .pipe(Schema.brand("AbsolutePath"))
export type AbsolutePath = typeof AbsolutePath.Type

export const RelativePath = Schema.String
  .check(Schema.isMinLength(1), Schema.isPattern(/^[^/]/))
  .pipe(Schema.brand("RelativePath"))
export type RelativePath = typeof RelativePath.Type

export const Rating = Schema.Number
  .check(Schema.isBetween({ minimum: 0, maximum: 10 }))
  .pipe(Schema.brand("Rating"))
export type Rating = typeof Rating.Type

export const Region = Schema.String
  .check(Schema.isPattern(/^[a-z]{2,12}$/))
  .pipe(Schema.brand("Region"))
export type Region = typeof Region.Type

export const RomFormat = Schema.String
  .check(Schema.isPattern(/^[a-z0-9]{1,10}$/))
  .pipe(Schema.brand("RomFormat"))
export type RomFormat = typeof RomFormat.Type

export const PathTemplate = Schema.String
  .check(Schema.isMinLength(1))
  .pipe(Schema.brand("PathTemplate"))
export type PathTemplate = typeof PathTemplate.Type

export const Count = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Count"))
export type Count = typeof Count.Type

export const Seed = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Seed"))
export type Seed = typeof Seed.Type

export const Weight = Schema.Number
  .check(Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Weight"))
export type Weight = typeof Weight.Type

export const Year = Schema.Number
  .check(Schema.isInt(), Schema.isBetween({ minimum: 1950, maximum: 2100 }))
  .pipe(Schema.brand("Year"))
export type Year = typeof Year.Type

export const TagString = Schema.String
  .check(Schema.isPattern(/^[a-z]+:[a-z0-9_-]+$/))
  .pipe(Schema.brand("TagString"))
export type TagString = typeof TagString.Type

/**
 * A system as this module receives it. Open, not a closed set: the canonical
 * list of systems belongs to whoever identifies roms, and this module is handed
 * a slug that has already been validated there. Re-deciding what a system is
 * would be a second opinion nobody asked for.
 */
export const SystemSlug = Schema.String
  .check(Schema.isPattern(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/))
  .pipe(Schema.brand("SystemSlug"))
export type SystemSlug = typeof SystemSlug.Type
