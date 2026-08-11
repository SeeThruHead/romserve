import { Schema } from "effect"

const hex = (length: number) => new RegExp(`^[a-f0-9]{${length}}$`)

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
