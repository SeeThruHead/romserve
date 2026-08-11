import { ByteSize, Crc32, Md5, Sha1 } from "@romserve/kernel"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import type { FileHashes } from "../hasher/hasher.ts"
import { DatIndex } from "./index.ts"
import { type DatFile, DatName, parseDat } from "./parse.ts"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fixturesDir = resolve(import.meta.dirname, "../../test/fixtures/dats")

const loadFixture = (name: string): Promise<string> => readFile(resolve(fixturesDir, name), "utf-8")

const nesFixture = async (): Promise<DatFile> =>
  parseDat(await loadFixture("Nintendo - Nintendo Entertainment System.xml"))

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

describe("DatIndex", () => {
  describe("construction", () => {
    test("builds from a parsed DatFile", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      expect(index.size).toBe(dat.games.length)
    })

    test("builds from multiple DatFiles", async () => {
      const nes = await nesFixture()
      const snes = parseDat(
        await loadFixture(
          "Nintendo - Super Nintendo Entertainment System.xml"
        )
      )
      const index = DatIndex.fromMany([nes, snes])
      expect(index.size).toBe(nes.games.length + snes.games.length)
    })

    test("empty DatFile produces empty index", () => {
      const dat: DatFile = {
        header: { name: DatName.make("Empty"), description: "Empty", version: "1" },
        games: []
      }
      const index = DatIndex.from(dat)
      expect(index.size).toBe(0)
    })
  })

  // ---------------------------------------------------------------------------
  // Lookup by SHA1
  // ---------------------------------------------------------------------------

  describe("lookupBySha1", () => {
    test("finds a known ROM by SHA1", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      const result = index.lookupBySha1(
        "016818BF6BAAF779F4F5C1658880B81D23EA40CA"
      )
      expect(result).toBeDefined()
      expect(result!.game.name).toBe("10-Yard Fight (USA, Europe)")
      expect(result!.rom.crc32).toBe("3d564757")
    })

    test("SHA1 lookup is case-insensitive", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      const upper = index.lookupBySha1(
        "016818BF6BAAF779F4F5C1658880B81D23EA40CA"
      )
      const lower = index.lookupBySha1(
        "016818bf6baaf779f4f5c1658880b81d23ea40ca"
      )
      expect(upper).toBeDefined()
      expect(lower).toBeDefined()
      expect(upper!.game.name).toBe(lower!.game.name)
    })

    test("returns undefined for unknown SHA1", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      expect(
        index.lookupBySha1("0000000000000000000000000000000000000000")
      ).toBeUndefined()
    })
  })

  // ---------------------------------------------------------------------------
  // Lookup by CRC32
  // ---------------------------------------------------------------------------

  describe("lookupByCrc32", () => {
    test("finds a known ROM by CRC32", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      const result = index.lookupByCrc32("3D564757")
      expect(result).toBeDefined()
      expect(result!.game.name).toBe("10-Yard Fight (USA, Europe)")
    })

    test("CRC32 lookup is case-insensitive", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      const upper = index.lookupByCrc32("3D564757")
      const lower = index.lookupByCrc32("3d564757")
      expect(upper).toBeDefined()
      expect(lower).toBeDefined()
      expect(upper!.game.name).toBe(lower!.game.name)
    })

    test("returns undefined for unknown CRC32", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      expect(index.lookupByCrc32("00000000")).toBeUndefined()
    })
  })

  // ---------------------------------------------------------------------------
  // Lookup by MD5
  // ---------------------------------------------------------------------------

  describe("lookupByMd5", () => {
    test("finds a known ROM by MD5", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      const result = index.lookupByMd5(
        "BD2C15391B0641D43A35E83F5FCE073A"
      )
      expect(result).toBeDefined()
      expect(result!.game.name).toBe("10-Yard Fight (USA, Europe)")
    })

    test("returns undefined for unknown MD5", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      expect(
        index.lookupByMd5("00000000000000000000000000000000")
      ).toBeUndefined()
    })
  })

  // ---------------------------------------------------------------------------
  // System name
  // ---------------------------------------------------------------------------

  describe("system", () => {
    test("exposes the system name from single DatFile", async () => {
      const dat = await nesFixture()
      const index = DatIndex.from(dat)
      expect(index.systems).toEqual([
        "Nintendo - Nintendo Entertainment System"
      ])
    })

    test("exposes multiple system names from fromMany", async () => {
      const nes = await nesFixture()
      const snes = parseDat(
        await loadFixture(
          "Nintendo - Super Nintendo Entertainment System.xml"
        )
      )
      const index = DatIndex.fromMany([nes, snes])
      expect(index.systems).toContain(
        "Nintendo - Nintendo Entertainment System"
      )
      expect(index.systems).toContain(
        "Nintendo - Super Nintendo Entertainment System (Combined)"
      )
    })
  })

  // ---------------------------------------------------------------------------
  // Property: every ROM in the DAT is findable by all three hashes
  // ---------------------------------------------------------------------------

  describe("property: all ROMs are indexed", () => {
    let dat: DatFile
    let index: DatIndex

    test("load fixture", async () => {
      dat = await nesFixture()
      index = DatIndex.from(dat)
    })

    test("every ROM is findable by SHA1", () => {
      dat.games.flatMap((game) => game.roms).forEach((rom) => {
        const result = index.lookupBySha1(rom.sha1!)
        expect(result).toBeDefined()
        expect(result!.rom.sha1).toBe(rom.sha1)
      })
    })

    test("every ROM is findable by CRC32", () => {
      dat.games.flatMap((game) => game.roms).forEach((rom) => {
        const result = index.lookupByCrc32(rom.crc32!)
        expect(result).toBeDefined()
        expect(result!.rom.crc32).toBe(rom.crc32)
      })
    })

    test("every ROM is findable by MD5", () => {
      dat.games.flatMap((game) => game.roms).forEach((rom) => {
        const result = index.lookupByMd5(rom.md5!)
        expect(result).toBeDefined()
        expect(result!.rom.md5).toBe(rom.md5)
      })
    })
  })
})

// ---------------------------------------------------------------------------
// identify — match on whatever the DAT actually published
// ---------------------------------------------------------------------------

const sha = (c: string): string => c.repeat(40)
const md5 = (c: string): string => c.repeat(32)
const crc = (c: string): string => c.repeat(8)

describe("DatIndex.identify", () => {
  const hashes = (sha1: string, md5: string, crc32: string): FileHashes => ({
    sha1: Sha1.make(sha1),
    md5: Md5.make(md5),
    crc32: Crc32.make(crc32)
  })

  const datOf = (
    roms: ReadonlyArray<{ sha1: string | null; md5: string | null; crc32: string }>
  ): DatFile => ({
    header: { name: DatName.make("Test"), description: "Test", version: "1" },
    games: roms.map((rom, i) => ({
      name: `Game ${i}`,
      description: `Game ${i}`,
      roms: [{
        name: `game-${i}.bin`,
        size: ByteSize.make(1024),
        crc32: Crc32.make(rom.crc32),
        md5: rom.md5 === null ? null : Md5.make(rom.md5),
        sha1: rom.sha1 === null ? null : Sha1.make(rom.sha1)
      }]
    }))
  })

  test("a CRC-only entry is reachable — it would be invisible to a SHA1 lookup", () => {
    const index = DatIndex.from(datOf([{ sha1: null, md5: null, crc32: crc("a") }]))

    expect(index.lookupBySha1(sha("f"))).toBeUndefined()
    expect(index.identify(hashes(sha("f"), md5("f"), crc("a")))?.game.name).toBe("Game 0")
  })

  test("SHA1 wins when the entry carries one", () => {
    const index = DatIndex.from(datOf([
      { sha1: sha("b"), md5: md5("b"), crc32: crc("b") },
      { sha1: null, md5: null, crc32: crc("c") }
    ]))

    expect(index.identify(hashes(sha("b"), md5("b"), crc("b")))?.game.name).toBe("Game 0")
  })

  test("a CRC hit on an entry with a different SHA1 returns nothing, not the wrong game", () => {
    const index = DatIndex.from(datOf([{ sha1: sha("b"), md5: md5("b"), crc32: crc("d") }]))

    expect(index.identify(hashes(sha("e"), md5("e"), crc("d")))).toBeUndefined()
  })

  test("two CRC-only entries sharing a CRC are ambiguous, so neither is guessed", () => {
    const index = DatIndex.from(datOf([
      { sha1: null, md5: null, crc32: crc("9") },
      { sha1: null, md5: null, crc32: crc("9") }
    ]))

    expect(index.identify(hashes(sha("1"), md5("1"), crc("9")))).toBeUndefined()
  })

  test("an entry is not lost when another shares its CRC", () => {
    // The old index kept one entry per key, silently discarding the rest.
    const index = DatIndex.from(datOf([
      { sha1: sha("2"), md5: md5("2"), crc32: crc("8") },
      { sha1: sha("3"), md5: md5("3"), crc32: crc("8") }
    ]))

    expect(index.identify(hashes(sha("2"), md5("2"), crc("8")))?.game.name).toBe("Game 0")
    expect(index.identify(hashes(sha("3"), md5("3"), crc("8")))?.game.name).toBe("Game 1")
  })

  test("an unknown file matches nothing", () => {
    const index = DatIndex.from(datOf([{ sha1: sha("b"), md5: md5("b"), crc32: crc("b") }]))

    expect(index.identify(hashes(sha("e"), md5("e"), crc("e")))).toBeUndefined()
  })
})
