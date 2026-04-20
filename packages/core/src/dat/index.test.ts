import { test, expect, describe } from "vitest"
import { test as fcTest } from "@fast-check/vitest"
import fc from "fast-check"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { parseDat, type DatFile, type DatGame } from "./parse.ts"
import { DatIndex } from "./index.ts"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fixturesDir = resolve(import.meta.dirname, "../../test/fixtures/dats")

const loadFixture = (name: string): Promise<string> =>
  readFile(resolve(fixturesDir, name), "utf-8")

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
        header: { name: "Empty", description: "Empty", version: "1" },
        games: [],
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
      expect(result!.rom.crc32).toBe("3D564757")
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
        "Nintendo - Nintendo Entertainment System",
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
      for (const game of dat.games) {
        for (const rom of game.roms) {
          const result = index.lookupBySha1(rom.sha1)
          expect(result).toBeDefined()
          expect(result!.rom.sha1).toBe(rom.sha1)
        }
      }
    })

    test("every ROM is findable by CRC32", () => {
      for (const game of dat.games) {
        for (const rom of game.roms) {
          const result = index.lookupByCrc32(rom.crc32)
          expect(result).toBeDefined()
          expect(result!.rom.crc32).toBe(rom.crc32)
        }
      }
    })

    test("every ROM is findable by MD5", () => {
      for (const game of dat.games) {
        for (const rom of game.roms) {
          const result = index.lookupByMd5(rom.md5)
          expect(result).toBeDefined()
          expect(result!.rom.md5).toBe(rom.md5)
        }
      }
    })
  })
})
