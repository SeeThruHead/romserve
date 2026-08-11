import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { GameId, Sha1, SystemSlug, TagString } from "./primitives.ts"

describe("Sha1", () => {
  test("accepts 40-char lowercase hex", () => {
    const s = "a".repeat(40)
    expect(Schema.decodeUnknownSync(Sha1)(s)).toBe(s)
  })

  test("rejects uppercase hex", () => {
    expect(() => Schema.decodeUnknownSync(Sha1)("A".repeat(40))).toThrow()
  })

  test("rejects wrong length", () => {
    expect(() => Schema.decodeUnknownSync(Sha1)("a".repeat(39))).toThrow()
    expect(() => Schema.decodeUnknownSync(Sha1)("a".repeat(41))).toThrow()
  })

  test("rejects non-hex chars", () => {
    expect(() => Schema.decodeUnknownSync(Sha1)("g".repeat(40))).toThrow()
  })
})

describe("GameId", () => {
  test("accepts positive integers", () => {
    expect(Schema.decodeUnknownSync(GameId)(1)).toBe(1)
    expect(Schema.decodeUnknownSync(GameId)(999)).toBe(999)
  })

  test("rejects zero and negatives", () => {
    expect(() => Schema.decodeUnknownSync(GameId)(0)).toThrow()
    expect(() => Schema.decodeUnknownSync(GameId)(-1)).toThrow()
  })

  test("rejects non-integers", () => {
    expect(() => Schema.decodeUnknownSync(GameId)(1.5)).toThrow()
  })
})

describe("SystemSlug", () => {
  test("accepts each seed system", () => {
    const slugs = ["nes", "snes", "gb", "gbc", "gba", "genesis"] as const
    slugs.forEach((slug) => {
      expect(Schema.decodeUnknownSync(SystemSlug)(slug)).toBe(slug)
    })
  })

  test("accepts any lowercase slug — there is no capability registry", () => {
    expect(Schema.decodeUnknownSync(SystemSlug)("n64")).toBe("n64")
    expect(Schema.decodeUnknownSync(SystemSlug)("pcenginecd")).toBe("pcenginecd")
  })

  test("rejects malformed slugs", () => {
    expect(() => Schema.decodeUnknownSync(SystemSlug)("SNES")).toThrow()
    expect(() => Schema.decodeUnknownSync(SystemSlug)("super nintendo")).toThrow()
    expect(() => Schema.decodeUnknownSync(SystemSlug)("a")).toThrow()
  })
})

describe("TagString", () => {
  test("accepts namespace:value", () => {
    expect(Schema.decodeUnknownSync(TagString)("region:usa")).toBe("region:usa")
    expect(Schema.decodeUnknownSync(TagString)("quality:bad-dump")).toBe("quality:bad-dump")
    expect(Schema.decodeUnknownSync(TagString)("source:no-intro")).toBe("source:no-intro")
  })

  test("rejects tags without namespace", () => {
    expect(() => Schema.decodeUnknownSync(TagString)("usa")).toThrow()
  })

  test("rejects uppercase", () => {
    expect(() => Schema.decodeUnknownSync(TagString)("Region:USA")).toThrow()
  })

  test("rejects empty sides", () => {
    expect(() => Schema.decodeUnknownSync(TagString)(":usa")).toThrow()
    expect(() => Schema.decodeUnknownSync(TagString)("region:")).toThrow()
  })
})
