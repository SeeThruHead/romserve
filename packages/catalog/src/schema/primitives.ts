import { Schema } from "effect"

import { Crc32, Md5, Sha1 } from "@romserve/kernel"

export { Crc32, Md5, Sha1, SystemSlug, TagString } from "@romserve/kernel"

export const Iso8601 = Schema.String
  .check(
    Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/)
  )
  .pipe(Schema.brand("Iso8601"))
export type Iso8601 = typeof Iso8601.Type

export const GameId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("GameId"))
export type GameId = typeof GameId.Type

export const ImportReviewId = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThan(0))
  .pipe(Schema.brand("ImportReviewId"))
export type ImportReviewId = typeof ImportReviewId.Type

/**
 * What the catalog needs in order to say what a file is.
 *
 * Deliberately not the store's `FileHashes`: the catalog does not know the store
 * exists, and a domain that imports another domain's type cannot be rewritten
 * apart from it. The orchestrator converts one into the other, which is its job.
 */
export const Digests = Schema.Struct({
  sha1: Sha1,
  crc32: Crc32,
  md5: Md5
})
export type Digests = typeof Digests.Type
