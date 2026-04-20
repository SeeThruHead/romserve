import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { Game, GameTag, ImportReview, Rom, RomTag } from "./rows.ts"

const sha1 = "a".repeat(40)

describe("Rom", () => {
  test("decodes a matched row", () => {
    const row = {
      sha1,
      gameId: 1,
      system: "snes" as const,
      sourcePath: "/roms/zelda.sfc",
      displayNameOverride: null,
      part: null,
      sizeBytes: 1048576,
      format: "sfc",
    }
    expect(Schema.decodeUnknownSync(Rom)(row)).toEqual(row)
  })

  test("decodes an unmatched row (gameId null)", () => {
    const row = {
      sha1,
      gameId: null,
      system: "snes" as const,
      sourcePath: "/roms/homebrew.sfc",
      displayNameOverride: "Homebrew Demo",
      part: null,
      sizeBytes: 32768,
      format: "sfc",
    }
    expect(Schema.decodeUnknownSync(Rom)(row)).toEqual(row)
  })

  test("rejects negative sizeBytes", () => {
    expect(() =>
      Schema.decodeUnknownSync(Rom)({
        sha1,
        gameId: null,
        system: "snes",
        sourcePath: "/x",
        displayNameOverride: null,
        part: null,
        sizeBytes: -1,
        format: "sfc",
      })
    ).toThrow()
  })
})

describe("Game", () => {
  test("decodes a full row", () => {
    const row = {
      id: 42,
      title: "Zelda",
      system: "snes" as const,
      year: 1991,
      ratingIgdb: 9.2,
      ratingMoby: 8.8,
      ratingUser: 10,
    }
    expect(Schema.decodeUnknownSync(Game)(row)).toEqual(row)
  })

  test("rejects non-integer id", () => {
    expect(() =>
      Schema.decodeUnknownSync(Game)({
        id: 1.5,
        title: null,
        system: null,
        year: null,
        ratingIgdb: null,
        ratingMoby: null,
        ratingUser: null,
      })
    ).toThrow()
  })
})

describe("RomTag / GameTag", () => {
  test("RomTag accepts a dat-origin tag", () => {
    const row = { sha1, tag: "region:usa" as const, origin: "dat" as const }
    expect(Schema.decodeUnknownSync(RomTag)(row)).toEqual(row)
  })

  test("GameTag accepts a user-origin tag", () => {
    const row = { gameId: 1, tag: "collection:favorites" as const, origin: "user" as const }
    expect(Schema.decodeUnknownSync(GameTag)(row)).toEqual(row)
  })

  test("rejects malformed tag string", () => {
    expect(() =>
      Schema.decodeUnknownSync(RomTag)({ sha1, tag: "no-colon", origin: "dat" })
    ).toThrow()
  })
})

describe("ImportReview", () => {
  test("decodes an entry with proposed tags", () => {
    const row = {
      id: 1,
      sha1,
      sourcePath: "/roms/hacks/kaizo.sfc",
      proposedSystem: "snes" as const,
      proposedTags: ["source:romhack" as const, "quality:bad-dump" as const],
      discoveredAt: "2026-04-18T12:00:00Z",
    }
    expect(Schema.decodeUnknownSync(ImportReview)(row)).toEqual(row)
  })

  test("decodes an entry with no inference (empty proposals)", () => {
    const row = {
      id: 2,
      sha1,
      sourcePath: "/roms/mystery.bin",
      proposedSystem: null,
      proposedTags: [],
      discoveredAt: "2026-04-18T12:00:00Z",
    }
    expect(Schema.decodeUnknownSync(ImportReview)(row)).toEqual(row)
  })

  test("rejects null sha1 (eager CAS means blob is always hashed)", () => {
    expect(() =>
      Schema.decodeUnknownSync(ImportReview)({
        id: 1,
        sha1: null,
        sourcePath: "/x",
        proposedSystem: null,
        proposedTags: [],
        discoveredAt: "2026-04-18T12:00:00Z",
      })
    ).toThrow()
  })
})
