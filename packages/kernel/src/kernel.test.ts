import { Schema } from "effect"
import { describe, expect, test } from "vitest"
import { Crc32, Md5, Sha1 } from "./hashes.ts"
import { Region, TagString } from "./identity.ts"
import { AbsolutePath, RelativePath, RomFormat } from "./paths.ts"
import { ByteSize, Rating, Year } from "./quantities.ts"
import { canonicalSystem, SystemSlug } from "./systems.ts"

const decode = <A, I>(schema: Schema.Codec<A, I>) => (input: I) =>
  Schema.decodeUnknownSync(schema)(input)

describe("hashes are distinct types, not interchangeable strings", () => {
  const sha1 = "a".repeat(40)
  const crc32 = "b".repeat(8)
  const md5 = "c".repeat(32)

  test("each accepts only its own width", () => {
    expect(decode(Sha1)(sha1)).toBe(sha1)
    expect(decode(Crc32)(crc32)).toBe(crc32)
    expect(decode(Md5)(md5)).toBe(md5)
  })

  test("a crc32 is not a sha1", () => {
    expect(() => decode(Sha1)(crc32)).toThrow()
  })

  test("an md5 is not a sha1", () => {
    expect(() => decode(Sha1)(md5)).toThrow()
  })

  test("a sha1 is not an md5", () => {
    expect(() => decode(Md5)(sha1)).toThrow()
  })

  test("uppercase hex is rejected — a SHA1 uppercased is not the same SHA1", () => {
    expect(() => decode(Sha1)(sha1.toUpperCase())).toThrow()
  })

  test("the brands are nominally distinct at compile time", () => {
    const asSha1: Sha1 = decode(Sha1)(sha1)
    // @ts-expect-error a Sha1 may not be used where a Crc32 is expected
    const asCrc32: Crc32 = asSha1
    expect(asCrc32).toBeDefined()
  })
})

describe("paths", () => {
  test("absolute requires a leading slash", () => {
    expect(decode(AbsolutePath)("/mnt/store")).toBe("/mnt/store")
    expect(() => decode(AbsolutePath)("mnt/store")).toThrow()
  })

  test("relative rejects a leading slash", () => {
    expect(decode(RelativePath)("snes/Zelda.sfc")).toBe("snes/Zelda.sfc")
    expect(() => decode(RelativePath)("/snes/Zelda.sfc")).toThrow()
    expect(() => decode(RelativePath)("")).toThrow()
  })

  test("an absolute path may not be used where a relative one is expected", () => {
    const root: AbsolutePath = decode(AbsolutePath)("/mnt/store")
    // @ts-expect-error a store root is not a link name
    const name: RelativePath = root
    expect(name).toBeDefined()
  })
})

describe("identity", () => {
  test("system slugs are the EmulationStation names", () => {
    expect(decode(SystemSlug)("pcenginecd")).toBe("pcenginecd")
    expect(decode(SystemSlug)("sg-1000")).toBe("sg-1000")
    expect(() => decode(SystemSlug)("PC Engine" as never)).toThrow()
  })

  test("tags are namespace-prefixed", () => {
    expect(decode(TagString)("genre:rpg")).toBe("genre:rpg")
    expect(() => decode(TagString)("rpg")).toThrow()
  })

  test("a region is not a system", () => {
    const region: Region = decode(Region)("usa")
    // @ts-expect-error a region is not one of the known systems
    const system: SystemSlug = region
    expect(system).toBeDefined()
  })

  test("systems are a closed set", () => {
    expect(decode(SystemSlug)("snes")).toBe("snes")
    expect(() => decode(SystemSlug)("Test System" as never)).toThrow()
    expect(() => decode(SystemSlug)("" as never)).toThrow()
  })

  test("another market's name for the same hardware resolves to one system", () => {
    expect(canonicalSystem("megadrive")).toBe("genesis")
    expect(canonicalSystem("MegaDrive")).toBe("genesis")
    expect(canonicalSystem("sfc")).toBe("snes")
    expect(canonicalSystem("snes")).toBe("snes")
    expect(canonicalSystem("not-a-system")).toBe(null)
  })
})

describe("quantities are bounded", () => {
  test("byte sizes are non-negative integers", () => {
    expect(decode(ByteSize)(1024)).toBe(1024)
    expect(() => decode(ByteSize)(-1)).toThrow()
    expect(() => decode(ByteSize)(1.5)).toThrow()
  })

  test("ratings are 0..10", () => {
    expect(decode(Rating)(7.5)).toBe(7.5)
    expect(() => decode(Rating)(11)).toThrow()
  })

  test("years are plausible", () => {
    expect(decode(Year)(1995)).toBe(1995)
    expect(() => decode(Year)(20260)).toThrow()
  })

  test("a rating may not be used as a byte size", () => {
    const rating: Rating = decode(Rating)(9)
    // @ts-expect-error distinct brands
    const size: ByteSize = rating
    expect(size).toBeDefined()
  })
})

describe("formats", () => {
  test("a rom format is a short lowercase token", () => {
    expect(decode(RomFormat)("sfc")).toBe("sfc")
    expect(() => decode(RomFormat)("Super Famicom")).toThrow()
  })
})
