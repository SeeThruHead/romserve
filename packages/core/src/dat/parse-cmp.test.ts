import { test, expect, describe } from "vitest"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { parseCmpDat } from "./parse-cmp.ts"

const fixturesDir = resolve(import.meta.dirname, "../../test/fixtures/dats-cmp")

const loadFixture = (name: string): Promise<string> =>
  readFile(resolve(fixturesDir, name), "utf-8")

describe("parseCmpDat", () => {
  describe("inline minimal DAT", () => {
    const sample = `
clrmamepro (
	name "Test System"
	description "Test System DAT"
	version "2026-01-01"
	homepage "example.org"
)

game (
	name "Cool Game (USA)"
	description "Cool Game (USA)"
	rom ( name "Cool Game (USA).bin" size 1024 crc DEADBEEF md5 ABCDEF0123456789ABCDEF0123456789 sha1 0123456789ABCDEF0123456789ABCDEF01234567 )
)

game (
	name "Another Game (Japan)"
	rom ( name "Another Game (Japan).bin" size 2048 crc CAFEBABE md5 0011223344556677889900AABBCCDDEE sha1 AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA )
)
`

    test("parses header fields", () => {
      const dat = parseCmpDat(sample)
      expect(dat.header.name).toBe("Test System")
      expect(dat.header.description).toBe("Test System DAT")
      expect(dat.header.version).toBe("2026-01-01")
    })

    test("parses all games", () => {
      const dat = parseCmpDat(sample)
      expect(dat.games).toHaveLength(2)
      expect(dat.games[0]!.name).toBe("Cool Game (USA)")
      expect(dat.games[1]!.name).toBe("Another Game (Japan)")
    })

    test("parses rom hashes and size", () => {
      const dat = parseCmpDat(sample)
      const rom = dat.games[0]!.roms[0]!
      expect(rom.name).toBe("Cool Game (USA).bin")
      expect(rom.size).toBe(1024)
      expect(rom.crc32).toBe("DEADBEEF")
      expect(rom.md5).toBe("ABCDEF0123456789ABCDEF0123456789")
      expect(rom.sha1).toBe("0123456789ABCDEF0123456789ABCDEF01234567")
    })
  })

  describe("real libretro-database fixture", () => {
    test("parses Pokemon Mini header", async () => {
      const dat = parseCmpDat(
        await loadFixture("Nintendo - Pokemon Mini.dat"),
      )
      expect(dat.header.name).toBe("Nintendo - Pokemon Mini")
    })

    test("finds a known game by name", async () => {
      const dat = parseCmpDat(
        await loadFixture("Nintendo - Pokemon Mini.dat"),
      )
      const game = dat.games.find((g) => g.name === "Mini Running Ant (World)")
      expect(game).toBeDefined()
      expect(game!.roms[0]!.crc32).toBe("296DA9BB")
      expect(game!.roms[0]!.sha1).toBe(
        "03C19D49263DFF65D655D54B89FC4FDECF56D876",
      )
    })

    test("every ROM has a valid SHA1", async () => {
      const dat = parseCmpDat(
        await loadFixture("Nintendo - Pokemon Mini.dat"),
      )
      for (const game of dat.games) {
        for (const rom of game.roms) {
          expect(rom.sha1).toMatch(/^[0-9A-F]{40}$/i)
        }
      }
    })
  })

  describe("edge cases", () => {
    test("empty string throws", () => {
      expect(() => parseCmpDat("")).toThrow()
    })

    test("missing clrmamepro block throws", () => {
      expect(() => parseCmpDat("game ( name \"foo\" )")).toThrow()
    })
  })
})
