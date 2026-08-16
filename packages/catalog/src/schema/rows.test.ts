import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { GameId, Iso8601 } from "../schema/primitives.ts"
import { AbsolutePath, ByteSize, Rating, RomFormat, SystemSlug, Year } from "../values.ts"
import { Game, GameTag, ImportReview, romFromRow, RomRow, RomTag } from "./rows.ts"

const sha1 = "a".repeat(40)

describe("Rom", () => {
  test("a row with a gameId becomes an Identified rom", () => {
    const row = {
      sha1,
      canonicalSha1: sha1,
      encoding: "raw" as const,
      gameId: GameId.make(1),
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/roms/zelda.sfc"),
      displayNameOverride: null,
      part: null,
      sizeBytes: ByteSize.make(1048576),
      format: RomFormat.make("sfc")
    }
    expect(romFromRow(Schema.decodeUnknownSync(RomRow)(row))).toEqual({
      _tag: "Identified",
      ...row
    })
  })

  test("a row without one becomes an Unidentified rom, which has no gameId", () => {
    const row = {
      sha1,
      canonicalSha1: sha1,
      encoding: "raw" as const,
      gameId: null,
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/roms/homebrew.sfc"),
      displayNameOverride: "Homebrew Demo",
      part: null,
      sizeBytes: ByteSize.make(32768),
      format: RomFormat.make("sfc")
    }
    const { gameId: _gameId, ...fields } = row
    expect(romFromRow(Schema.decodeUnknownSync(RomRow)(row))).toEqual({
      _tag: "Unidentified",
      ...fields
    })
  })

  test("rejects negative sizeBytes", () => {
    expect(() =>
      Schema.decodeUnknownSync(RomRow)({
        sha1,
        canonicalSha1: sha1,
        encoding: "raw",
        gameId: null,
        system: SystemSlug.make("snes"),
        sourcePath: AbsolutePath.make("/x"),
        displayNameOverride: null,
        part: null,
        sizeBytes: -1,
        format: RomFormat.make("sfc")
      })
    ).toThrow()
  })
})

describe("Game", () => {
  test("decodes a full row", () => {
    const row = {
      id: 42,
      title: "Zelda",
      system: SystemSlug.make("snes"),
      year: Year.make(1991),
      ratingIgdb: Rating.make(9.2),
      ratingMoby: Rating.make(8.8),
      ratingUser: Rating.make(10)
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
        ratingUser: null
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
    const row = {
      gameId: GameId.make(1),
      tag: "collection:favorites" as const,
      origin: "user" as const
    }
    expect(Schema.decodeUnknownSync(GameTag)(row)).toEqual(row)
  })

  test("rejects malformed tag string", () => {
    expect(() => Schema.decodeUnknownSync(RomTag)({ sha1, tag: "no-colon", origin: "dat" }))
      .toThrow()
  })
})

describe("ImportReview", () => {
  test("decodes an entry with proposed tags", () => {
    const row = {
      id: 1,
      sha1,
      sourcePath: AbsolutePath.make("/roms/hacks/kaizo.sfc"),
      proposedSystem: SystemSlug.make("snes"),
      proposedGameId: null,
      proposedTags: ["source:romhack" as const, "quality:bad-dump" as const],
      discoveredAt: Iso8601.make("2026-04-18T12:00:00Z")
    }
    expect(Schema.decodeUnknownSync(ImportReview)(row)).toEqual(row)
  })

  test("decodes an entry with no inference (empty proposals)", () => {
    const row = {
      id: 2,
      sha1,
      sourcePath: AbsolutePath.make("/roms/mystery.bin"),
      proposedSystem: null,
      proposedGameId: null,
      proposedTags: [],
      discoveredAt: Iso8601.make("2026-04-18T12:00:00Z")
    }
    expect(Schema.decodeUnknownSync(ImportReview)(row)).toEqual(row)
  })

  test("rejects null sha1 (eager CAS means blob is always hashed)", () => {
    expect(() =>
      Schema.decodeUnknownSync(ImportReview)({
        id: 1,
        sha1: null,
        sourcePath: AbsolutePath.make("/x"),
        proposedSystem: null,
        proposedGameId: null,
        proposedTags: [],
        discoveredAt: Iso8601.make("2026-04-18T12:00:00Z")
      })
    ).toThrow()
  })
})
