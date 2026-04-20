import { test, expect, describe } from "vitest"
import { test as fcTest } from "@fast-check/vitest"
import fc from "fast-check"
import { Effect } from "effect"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import {
  DatParser,
  DatParserLive,
  parseDat,
  type DatFile,
  type DatGame,
  type DatRom,
} from "./parse.ts"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fixturesDir = resolve(import.meta.dirname, "../../test/fixtures/dats")

const loadFixture = (name: string): Promise<string> =>
  readFile(resolve(fixturesDir, name), "utf-8")

const nesFixture = () =>
  loadFixture("Nintendo - Nintendo Entertainment System.xml")

const snesFixture = () =>
  loadFixture("Nintendo - Super Nintendo Entertainment System.xml")

const gbFixture = () => loadFixture("Nintendo - Game Boy.xml")

const genesisFixture = () =>
  loadFixture("Sega - Mega Drive - Genesis.xml")

// ---------------------------------------------------------------------------
// Parsing — structure
// ---------------------------------------------------------------------------

describe("parseDat", () => {
  describe("header", () => {
    test("parses system name from header", async () => {
      const dat = parseDat(await nesFixture())
      expect(dat.header.name).toBe(
        "Nintendo - Nintendo Entertainment System"
      )
    })

    test("parses version/date from header", async () => {
      const dat = parseDat(await nesFixture())
      expect(dat.header.version).toBe("20200727-154945")
    })

    test("parses description from header", async () => {
      const dat = parseDat(await nesFixture())
      expect(dat.header.description).toBe(
        "Nintendo - Nintendo Entertainment System"
      )
    })
  })

  describe("game count", () => {
    test("NES DAT contains 3059 games", async () => {
      const dat = parseDat(await nesFixture())
      expect(dat.games).toHaveLength(3059)
    })

    test("SNES DAT contains 3633 games", async () => {
      const dat = parseDat(await snesFixture())
      expect(dat.games).toHaveLength(3633)
    })

    test("Game Boy DAT contains 1654 games", async () => {
      const dat = parseDat(await gbFixture())
      expect(dat.games).toHaveLength(1654)
    })

    test("Genesis DAT contains 2565 games", async () => {
      const dat = parseDat(await genesisFixture())
      expect(dat.games).toHaveLength(2565)
    })
  })

  describe("known games", () => {
    test("finds Super Mario Bros. (World) by name", async () => {
      const dat = parseDat(await nesFixture())
      const smb = dat.games.find(
        (g) => g.name === "Super Mario Bros. (World) (HVC-SM)"
      )
      expect(smb).toBeDefined()
      expect(smb!.roms).toHaveLength(1)
      expect(smb!.roms[0]!.sha1).toBe(
        "FACEE9C577A5262DBE33AC4930BB0B58C8C037F7"
      )
    })

    test("parses all hash fields for a known ROM", async () => {
      const dat = parseDat(await nesFixture())
      const game = dat.games.find(
        (g) => g.name === "10-Yard Fight (USA, Europe)"
      )
      expect(game).toBeDefined()
      const rom = game!.roms[0]!
      expect(rom.crc32).toBe("3D564757")
      expect(rom.md5).toBe("BD2C15391B0641D43A35E83F5FCE073A")
      expect(rom.sha1).toBe("016818BF6BAAF779F4F5C1658880B81D23EA40CA")
      expect(rom.size).toBe(40960)
    })

    test("parses ROM filename", async () => {
      const dat = parseDat(await nesFixture())
      const game = dat.games.find((g) => g.name === "1942 (Japan, USA)")
      expect(game!.roms[0]!.name).toBe("1942 (Japan, USA).nes")
    })
  })

  describe("edge cases", () => {
    test("empty string returns error", () => {
      expect(() => parseDat("")).toThrow()
    })

    test("malformed XML returns error", () => {
      expect(() => parseDat("<not><valid><xml")).toThrow()
    })

    test("valid XML but not a DAT returns error", () => {
      expect(() =>
        parseDat('<?xml version="1.0"?><html><body/></html>')
      ).toThrow()
    })

    test("DAT with no games returns empty games array", () => {
      const xml = `<?xml version="1.0"?>
        <datafile>
          <header>
            <name>Empty</name>
            <description>Empty</description>
            <version>1</version>
          </header>
        </datafile>`
      const dat = parseDat(xml)
      expect(dat.games).toHaveLength(0)
      expect(dat.header.name).toBe("Empty")
    })
  })
})

// ---------------------------------------------------------------------------
// Property-based — hash format invariants
// ---------------------------------------------------------------------------

describe("parseDat — hash invariants", () => {
  // We test properties over the REAL parsed data, not generated data.
  // This is the right use of property testing here: assert invariants
  // over every single entry in a real dataset.

  let nesGames: ReadonlyArray<DatGame>

  test("load NES fixture for property tests", async () => {
    const dat = parseDat(await nesFixture())
    nesGames = dat.games
    expect(nesGames.length).toBeGreaterThan(0)
  })

  test("every ROM has a valid SHA1 (40 hex chars)", () => {
    for (const game of nesGames) {
      for (const rom of game.roms) {
        expect(rom.sha1).toMatch(/^[0-9A-F]{40}$/i)
      }
    }
  })

  test("every ROM has a valid CRC32 (8 hex chars)", () => {
    for (const game of nesGames) {
      for (const rom of game.roms) {
        expect(rom.crc32).toMatch(/^[0-9A-F]{8}$/i)
      }
    }
  })

  test("every ROM has a valid MD5 (32 hex chars)", () => {
    for (const game of nesGames) {
      for (const rom of game.roms) {
        expect(rom.md5).toMatch(/^[0-9A-F]{32}$/i)
      }
    }
  })

  test("every ROM has a positive size", () => {
    for (const game of nesGames) {
      for (const rom of game.roms) {
        expect(rom.size).toBeGreaterThan(0)
      }
    }
  })

  test("every game has a non-empty name", () => {
    for (const game of nesGames) {
      expect(game.name.length).toBeGreaterThan(0)
    }
  })

  test("every ROM has a non-empty filename", () => {
    for (const game of nesGames) {
      for (const rom of game.roms) {
        expect(rom.name.length).toBeGreaterThan(0)
      }
    }
  })

  test("every game has at least one ROM", () => {
    for (const game of nesGames) {
      expect(game.roms.length).toBeGreaterThan(0)
    }
  })

  test("no duplicate SHA1 hashes across all ROMs", () => {
    const seen = new Set<string>()
    for (const game of nesGames) {
      for (const rom of game.roms) {
        const lower = rom.sha1.toLowerCase()
        expect(seen.has(lower)).toBe(false)
        seen.add(lower)
      }
    }
  })
})

// ---------------------------------------------------------------------------
// Property-based — generated XML (fast-check)
// ---------------------------------------------------------------------------

describe("parseDat — generated inputs", () => {
  const sha1Arb = fc.stringMatching(/^[0-9A-F]{40}$/)
  const crc32Arb = fc.stringMatching(/^[0-9A-F]{8}$/)
  const md5Arb = fc.stringMatching(/^[0-9A-F]{32}$/)

  // Game names: printable chars that won't break XML
  const gameNameArb = fc.stringMatching(/^[a-zA-Z0-9 ._\-()!'+]{1,80}$/)

  const datGameArb = fc.record({
    name: gameNameArb,
    sha1: sha1Arb,
    crc32: crc32Arb,
    md5: md5Arb,
    size: fc.integer({ min: 1, max: 100_000_000 })
  })

  const buildDatXml = (
    games: ReadonlyArray<{
      name: string
      sha1: string
      crc32: string
      md5: string
      size: number
    }>
  ): string => {
    const gameEntries = games
      .map(
        (g) =>
          `<game name="${g.name}"><rom name="${g.name}.bin" size="${g.size}" crc="${g.crc32}" md5="${g.md5}" sha1="${g.sha1}"/></game>`
      )
      .join("\n")
    return `<?xml version="1.0"?><datafile><header><name>Test</name><description>Test</description><version>1</version></header>${gameEntries}</datafile>`
  }

  fcTest.prop(
    [fc.array(datGameArb, { minLength: 1, maxLength: 50 })]
  )("parsed game count matches input count", (games) => {
    const xml = buildDatXml(games)
    const dat = parseDat(xml)
    expect(dat.games).toHaveLength(games.length)
  })

  fcTest.prop(
    [fc.array(datGameArb, { minLength: 1, maxLength: 20 })]
  )("all hashes are preserved through parsing", (games) => {
    const xml = buildDatXml(games)
    const dat = parseDat(xml)
    for (let i = 0; i < games.length; i++) {
      expect(dat.games[i]!.roms[0]!.sha1).toBe(games[i]!.sha1)
      expect(dat.games[i]!.roms[0]!.crc32).toBe(games[i]!.crc32)
      expect(dat.games[i]!.roms[0]!.md5).toBe(games[i]!.md5)
      expect(dat.games[i]!.roms[0]!.size).toBe(games[i]!.size)
    }
  })

  fcTest.prop(
    [fc.array(datGameArb, { minLength: 1, maxLength: 20 })]
  )("all game names are preserved through parsing", (games) => {
    const xml = buildDatXml(games)
    const dat = parseDat(xml)
    for (let i = 0; i < games.length; i++) {
      expect(dat.games[i]!.name).toBe(games[i]!.name)
    }
  })
})

// ---------------------------------------------------------------------------
// DatParser Service
// ---------------------------------------------------------------------------

describe("DatParser service", () => {
  test("succeeds on a valid DAT", async () => {
    const xml = await nesFixture()
    const dat = await Effect.runPromise(
      Effect.gen(function*() {
        const parser = yield* DatParser
        return yield* parser.parse(xml)
      }).pipe(Effect.provide(DatParserLive)),
    )
    expect(dat.header.name).toBe("Nintendo - Nintendo Entertainment System")
    expect(dat.games.length).toBeGreaterThan(0)
  })

  test("fails with DatParseError on malformed XML", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const parser = yield* DatParser
        return yield* parser.parse("<not><valid><xml")
      }).pipe(Effect.provide(DatParserLive)),
    )
    expect(exit._tag).toBe("Failure")
  })
})
