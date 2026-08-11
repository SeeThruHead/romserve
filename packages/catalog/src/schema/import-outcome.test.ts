import { AbsolutePath, SystemSlug, TagString } from "@romserve/kernel"
import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { GameId } from "../schema/primitives.ts"
import { ImportOutcome, Matched, Unmatched } from "./import-outcome.ts"
import type { Sha1 } from "./primitives.ts"

const sha1 = "a".repeat(40) as Sha1

describe("ImportOutcome", () => {
  test("decodes a Matched outcome", () => {
    const m = {
      _tag: "Matched" as const,
      sha1,
      gameId: GameId.make(42),
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/roms/zelda.sfc"),
      tags: [TagString.make("region:usa" as const), TagString.make("source:no-intro" as const)]
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(m)).toEqual(m)
  })

  test("decodes an Unmatched outcome with proposed tags", () => {
    const u = {
      _tag: "Unmatched" as const,
      sha1,
      sourcePath: AbsolutePath.make("/roms/hacks/kaizo.sfc"),
      proposedSystem: SystemSlug.make("snes"),
      proposedTags: ["source:romhack" as const]
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(u)).toEqual(u)
  })

  test("decodes an Unmatched outcome with no inference (empty proposals)", () => {
    const u = {
      _tag: "Unmatched" as const,
      sha1,
      sourcePath: AbsolutePath.make("/roms/mystery.bin"),
      proposedSystem: null,
      proposedTags: []
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(u)).toEqual(u)
  })

  test("Matched without gameId is rejected", () => {
    expect(() =>
      Schema.decodeUnknownSync(Matched)({
        _tag: "Matched",
        sha1,
        system: SystemSlug.make("snes"),
        sourcePath: AbsolutePath.make("/x"),
        tags: []
      })
    ).toThrow()
  })

  test("Unmatched always has a sha1 (eager CAS)", () => {
    const u: Unmatched = {
      _tag: "Unmatched",
      sha1,
      sourcePath: AbsolutePath.make("/x"),
      proposedSystem: null,
      proposedTags: []
    }
    expect(u.sha1).toBe(sha1)
  })

  test("Unmatched._tag must be the literal 'Unmatched'", () => {
    expect(() =>
      Schema.decodeUnknownSync(Unmatched)({
        _tag: "Matched",
        sha1,
        sourcePath: AbsolutePath.make("/x"),
        proposedSystem: null,
        proposedTags: []
      })
    ).toThrow()
  })
})
