import { AbsolutePath, ByteSize, SystemSlug, TagString } from "@romserve/kernel"
import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { ImportOutcome, Matched, Unmatched } from "./import-outcome.ts"
import type { Sha1 } from "./primitives.ts"

const sha1 = "a".repeat(40) as Sha1

describe("ImportOutcome", () => {
  test("decodes a Matched outcome", () => {
    const m = {
      _tag: "Matched" as const,
      sha1,
      canonicalSha1: sha1,
      encoding: "raw" as const,
      canonicalName: "The Legend of Zelda - A Link to the Past (USA)",
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/roms/zelda.sfc"),
      sizeBytes: ByteSize.make(1024),
      tags: [TagString.make("region:usa" as const), TagString.make("source:no-intro" as const)]
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(m)).toEqual(m)
  })

  test("decodes an Unmatched outcome with proposed tags", () => {
    const u = {
      _tag: "Unmatched" as const,
      sha1,
      canonicalSha1: sha1,
      encoding: "raw" as const,
      sourcePath: AbsolutePath.make("/roms/hacks/kaizo.sfc"),
      system: SystemSlug.make("snes"),
      sizeBytes: ByteSize.make(1024),
      proposedTags: ["source:romhack" as const]
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(u)).toEqual(u)
  })

  // Unmatched means no DAT recognised it, not that we do not know where it goes.
  test("decodes an Unmatched outcome, which still carries its system", () => {
    const u = {
      _tag: "Unmatched" as const,
      sha1,
      canonicalSha1: sha1,
      encoding: "raw" as const,
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/roms/mystery.bin"),
      sizeBytes: ByteSize.make(1024),
      proposedTags: []
    }
    expect(Schema.decodeUnknownSync(ImportOutcome)(u)).toEqual(u)
  })

  test("Unmatched without a system is rejected", () => {
    expect(() =>
      Schema.decodeUnknownSync(Unmatched)({
        _tag: "Unmatched",
        sha1,
        canonicalSha1: sha1,
        encoding: "raw" as const,
        sourcePath: "/roms/mystery.bin",
        proposedTags: []
      })
    ).toThrow()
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
      canonicalSha1: sha1,
      encoding: "raw" as const,
      sourcePath: AbsolutePath.make("/x"),
      system: SystemSlug.make("snes"),
      sizeBytes: ByteSize.make(1024),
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
        system: null,
        proposedTags: []
      })
    ).toThrow()
  })
})
