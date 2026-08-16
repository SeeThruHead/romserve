import { test as fcTest } from "@fast-check/vitest"
import { Schema } from "effect"
import * as fc from "fast-check"
import { describe, expect } from "vitest"
import { AbsolutePath, Rating, RomFormat, Year } from "../values.ts"
import { ImportOutcome, Matched, Unmatched } from "./import-outcome.ts"
import { GameId, Iso8601, Sha1, SystemSlug, TagString } from "./primitives.ts"
import { Game, GameTag, ImportReview, romFromRow, RomRow, RomTag, rowFromRom } from "./rows.ts"

const sha1Arb = fc.stringMatching(/^[a-f0-9]{40}$/).map(Sha1.make)
const gameIdArb = fc.integer({ min: 1, max: 1_000_000 })
const systemSlugArb = fc.constantFrom("nes", "snes", "gb", "gbc", "gba", "genesis").map(
  SystemSlug.make
)
const tagArb = fc.tuple(
  fc.stringMatching(/^[a-z]+$/).filter((s) => s.length > 0),
  fc.stringMatching(/^[a-z0-9_-]+$/).filter((s) => s.length > 0)
).map(([ns, v]) => `${ns}:${v}`)
const originArb = fc.constantFrom("dat", "inference", "user", "igdb", "moby")

const roundTrip = <A, I>(schema: Schema.Codec<A, I>, value: I) => {
  const decoded = Schema.decodeUnknownSync(schema)(value)
  const encoded = Schema.encodeUnknownSync(schema)(decoded)
  expect(encoded).toEqual(value)
}

describe("primitive round-trips", () => {
  fcTest.prop([sha1Arb])("Sha1", (v) => roundTrip(Sha1, v))
  fcTest.prop([gameIdArb])("GameId", (v) => roundTrip(GameId, v))
  fcTest.prop([systemSlugArb])("SystemSlug", (v) => roundTrip(SystemSlug, v))
  fcTest.prop([tagArb])("TagString", (v) => roundTrip(TagString, v))
})

const romRowArb = fc.record({
  sha1: sha1Arb,
  canonicalSha1: sha1Arb,
  encoding: fc.constantFrom("raw" as const, "zip" as const, "chd" as const),
  gameId: fc.option(gameIdArb, { nil: null }).map((id) => id === null ? null : GameId.make(id)),
  system: systemSlugArb,
  sourcePath: fc.stringMatching(/^\/[a-z0-9._\-/]{1,40}$/).map(AbsolutePath.make),
  displayNameOverride: fc.option(fc.string({ maxLength: 80 }), { nil: null }),
  part: fc.option(fc.string({ maxLength: 20 }), { nil: null }),
  sizeBytes: fc.integer({ min: 0, max: 2 ** 32 }),
  format: fc.constantFrom("nes", "sfc", "gb", "gbc", "gba", "md", "chd").map(RomFormat.make)
})

const gameArb = fc.record({
  id: gameIdArb,
  title: fc.string({ minLength: 1, maxLength: 80 }),
  system: systemSlugArb,
  year: fc.option(fc.integer({ min: 1970, max: 2030 }).map(Year.make), { nil: null }),
  ratingIgdb: fc.option(fc.double({ min: 0, max: 10, noNaN: true }).map(Rating.make), {
    nil: null
  }),
  ratingMoby: fc.option(fc.double({ min: 0, max: 10, noNaN: true }).map(Rating.make), {
    nil: null
  }),
  ratingUser: fc.option(fc.integer({ min: 0, max: 10 }).map(Rating.make), { nil: null })
})

const romTagArb = fc.record({
  sha1: sha1Arb,
  tag: tagArb,
  origin: fc.option(originArb, { nil: null })
})

const gameTagArb = fc.record({
  gameId: gameIdArb,
  tag: tagArb,
  origin: fc.option(originArb, { nil: null })
})

const importReviewArb = fc.record({
  id: fc.integer({ min: 1, max: 1_000_000 }),
  sha1: sha1Arb,
  sourcePath: fc.stringMatching(/^\/[a-z0-9._\-/]{1,40}$/).map(AbsolutePath.make),
  proposedSystem: fc.option(systemSlugArb, { nil: null }),
  proposedGameId: fc.option(gameIdArb, { nil: null }).map((id) =>
    id === null ? null : GameId.make(id)
  ),
  proposedTags: fc.array(tagArb, { maxLength: 10 }),
  discoveredAt: fc.date({
    min: new Date("2000-01-01"),
    max: new Date("2100-01-01"),
    noInvalidDate: true
  }).map((d) => Iso8601.make(d.toISOString()))
})

describe("row round-trips", () => {
  fcTest.prop([romRowArb])("RomRow", (v) => roundTrip(RomRow, v))
  // The union and the row are two views of the same value; mapping either way
  // and back must land where it started.
  fcTest.prop([romRowArb])("RomRow → Rom → RomRow", (v) => {
    expect(rowFromRom(romFromRow(v))).toEqual(v)
  })
  fcTest.prop([gameArb])("Game", (v) => roundTrip(Game, v))
  fcTest.prop([romTagArb])("RomTag", (v) => roundTrip(RomTag, v))
  fcTest.prop([gameTagArb])("GameTag", (v) => roundTrip(GameTag, v))
  fcTest.prop([importReviewArb])("ImportReview", (v) => roundTrip(ImportReview, v))
})

const matchedArb = fc.record({
  _tag: fc.constant("Matched" as const),
  sha1: sha1Arb,
  canonicalSha1: sha1Arb,
  encoding: fc.constantFrom("raw" as const, "zip" as const, "chd" as const),
  system: systemSlugArb,
  sourcePath: fc.stringMatching(/^\/[a-z0-9._\-/]{1,40}$/).map(AbsolutePath.make),
  sizeBytes: fc.integer({ min: 0, max: 2 ** 32 }),
  canonicalName: fc.string({ minLength: 1, maxLength: 60 }),
  tags: fc.array(tagArb, { maxLength: 10 })
})

const unmatchedArb = fc.record({
  _tag: fc.constant("Unmatched" as const),
  sha1: sha1Arb,
  canonicalSha1: sha1Arb,
  encoding: fc.constantFrom("raw" as const, "zip" as const, "chd" as const),
  sourcePath: fc.stringMatching(/^\/[a-z0-9._\-/]{1,40}$/).map(AbsolutePath.make),
  system: systemSlugArb,
  sizeBytes: fc.integer({ min: 0, max: 2 ** 32 }),
  proposedTags: fc.array(tagArb, { maxLength: 10 })
})

describe("ImportOutcome round-trips", () => {
  fcTest.prop([matchedArb])("Matched", (v) => roundTrip(Matched, v))
  fcTest.prop([unmatchedArb])("Unmatched", (v) => roundTrip(Unmatched, v))
  fcTest.prop([fc.oneof(matchedArb, unmatchedArb)])(
    "ImportOutcome union",
    (v) => roundTrip(ImportOutcome, v)
  )
})
