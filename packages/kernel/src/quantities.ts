import { Schema } from "effect"

export const ByteSize = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("ByteSize"))
export type ByteSize = typeof ByteSize.Type

export const Count = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Count"))
export type Count = typeof Count.Type

export const Seed = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Seed"))
export type Seed = typeof Seed.Type

export const Rating = Schema.Number
  .check(Schema.isBetween({ minimum: 0, maximum: 10 }))
  .pipe(Schema.brand("Rating"))
export type Rating = typeof Rating.Type

export const Weight = Schema.Number
  .check(Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("Weight"))
export type Weight = typeof Weight.Type

export const Year = Schema.Number
  .check(Schema.isInt(), Schema.isBetween({ minimum: 1950, maximum: 2100 }))
  .pipe(Schema.brand("Year"))
export type Year = typeof Year.Type
