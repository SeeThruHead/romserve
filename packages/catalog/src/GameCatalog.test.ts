import { test as fcTest } from "@fast-check/vitest"
import { Effect, Layer } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import * as fc from "fast-check"
import { describe, expect, test } from "vitest"
import { GameCatalog } from "./GameCatalog.ts"
import { GameRepository } from "./repository/GameRepository.ts"
import { GameTagRepository } from "./repository/GameTagRepository.ts"
import { ImportReviewRepository } from "./repository/ImportReviewRepository.ts"
import { RomRepository } from "./repository/RomRepository.ts"
import { RomTagRepository } from "./repository/RomTagRepository.ts"
import type { ImportOutcome, Matched, Unmatched } from "./schema/import-outcome.ts"
import type { Sha1, TagString } from "./schema/primitives.ts"
import { migrations as catalogMigrations } from "./sql/migrations/index.ts"
import * as TestDatabase from "./testDatabase.test-support.ts"
import { AbsolutePath, ByteSize, SystemSlug } from "./values.ts"

const RepoLayer = Layer.mergeAll(
  RomRepository.Default,
  RomTagRepository.Default,
  GameRepository.Default,
  GameTagRepository.Default,
  ImportReviewRepository.Default
)

const TestLayer = GameCatalog.layer.pipe(
  Layer.provideMerge(RepoLayer),
  Layer.provideMerge(TestDatabase.migratorFor(catalogMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

const sha = (c: string): Sha1 => c.repeat(40) as Sha1
const tag = (v: string): TagString => v as TagString

const matched = (c: string, gameId: number, path: string): Matched => ({
  _tag: "Matched",
  sha1: sha(c),
  canonicalSha1: sha(c),
  encoding: "raw",
  canonicalName: `Game ${gameId} (World)`,
  system: SystemSlug.make("snes"),
  sizeBytes: ByteSize.make(1024),
  sourcePath: AbsolutePath.make(path),
  tags: [tag("region:usa"), tag("source:no-intro")]
})

const unmatched = (c: string, path: string): Unmatched => ({
  _tag: "Unmatched",
  sha1: sha(c),
  canonicalSha1: sha(c),
  encoding: "raw",
  sourcePath: AbsolutePath.make(path),
  system: SystemSlug.make("snes"),
  sizeBytes: ByteSize.make(1024),
  proposedTags: [tag("source:romhack")]
})

describe("GameCatalog.persistImport", () => {
  test("Matched outcome writes a roms row carrying the DAT name, plus rom_tags", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        yield* catalog.persistImport([matched("a", 42, "/roms/zelda.sfc")])
        const roms = yield* sql<{ sha1: string; gameId: number | null; title: string | null }>`
          SELECT sha1, game_id AS "gameId", display_name_override AS "title" FROM roms
        `
        const tags = yield* sql<{ sha1: string; tag: string; origin: string | null }>`
          SELECT sha1, tag, origin FROM rom_tags ORDER BY tag
        `
        const reviews = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM import_review`
        return { roms, tags, reviews }
      }).pipe(Effect.provide(TestLayer))
    )

    // No gameId: being identified by a DAT and being linked to a game row are
    // different facts, and nothing produces game rows yet.
    expect(result.roms).toEqual([
      { sha1: sha("a"), gameId: null, title: "Game 42 (World)" }
    ])
    expect(result.tags).toEqual([
      { sha1: sha("a"), tag: "region:usa", origin: "dat" },
      { sha1: sha("a"), tag: "source:no-intro", origin: "dat" }
    ])
    expect(result.reviews[0]!.n).toBe(0)
  })

  test("Unmatched outcome writes a roms row with game_id = null + import_review row", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        yield* catalog.persistImport([unmatched("b", "/roms/hacks/kaizo.sfc")])
        const roms = yield* sql<{ sha1: string; gameId: number | null }>`
          SELECT sha1, game_id AS "gameId" FROM roms
        `
        const reviews = yield* sql<
          { sha1: string; sourcePath: string; proposedSystem: string | null; proposedTags: string }
        >`
          SELECT sha1, source_path AS "sourcePath", proposed_system AS "proposedSystem",
                 proposed_tags AS "proposedTags" FROM import_review
        `
        const tags = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM rom_tags`
        return { roms, reviews, tags }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.roms).toEqual([{ sha1: sha("b"), gameId: null }])
    expect(result.reviews).toHaveLength(1)
    expect(result.reviews[0]).toMatchObject({
      sha1: sha("b"),
      sourcePath: AbsolutePath.make("/roms/hacks/kaizo.sfc"),
      proposedSystem: SystemSlug.make("snes")
    })
    expect(JSON.parse(result.reviews[0]!.proposedTags)).toEqual(["source:romhack"])
    expect(result.tags[0]!.n).toBe(0)
  })

  // One game, one entry. A chd and its cue+bin, or a zipped and an unzipped
  // copy, are two blobs of one game — the second must not become a second rom.
  test("a second encoding of a game already held does not add a row", async () => {
    const first: Matched = { ...matched("a", 1, "/a.sfc"), canonicalSha1: sha("f") }
    const second: Matched = { ...matched("b", 1, "/a.zip"), canonicalSha1: sha("f") }

    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        yield* catalog.persistImport([first])
        yield* catalog.persistImport([second])
        return yield* sql<{ sha1: string; canonicalSha1: string; encoding: string }>`
          SELECT sha1, canonical_sha1 AS "canonicalSha1", encoding FROM roms
        `
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual([
      { sha1: sha("a"), canonicalSha1: sha("f"), encoding: "raw" }
    ])
  })

  test("a rom stored raw has the same hash twice", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        yield* catalog.persistImport([matched("a", 1, "/a.sfc")])
        return yield* sql<{ sha1: string; canonicalSha1: string }>`
          SELECT sha1, canonical_sha1 AS "canonicalSha1" FROM roms
        `
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result[0]!.canonicalSha1).toBe(result[0]!.sha1)
  })

  // The whole batch is one transaction. Failure is triggered through the public
  // API rather than by swapping a repository: the repositories are the
  // catalog's own business now, and a test that reaches for one is asserting
  // something no caller could.
  test("failure mid-batch rolls back every row", async () => {
    const impossible = {
      ...matched("c", 3, "/3.sfc"),
      sizeBytes: -1 as ByteSize
    }

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        yield* catalog.persistImport([matched("a", 1, "/1.sfc"), impossible])
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")

    const rows = await Effect.runPromise(
      Effect.gen(function*() {
        const sql = yield* Client.SqlClient
        return yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM roms`
      }).pipe(Effect.provide(TestLayer))
    )

    expect(rows[0]!.n).toBe(0)
  })

  test("calling persistImport twice with the same outcomes is a no-op on the 2nd call", async () => {
    const outcomes: ReadonlyArray<ImportOutcome> = [
      matched("a", 1, "/a.sfc"),
      unmatched("b", "/b.sfc")
    ]

    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        yield* catalog.persistImport(outcomes)
        yield* catalog.persistImport(outcomes)
        const roms = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM roms`
        const reviews = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM import_review`
        const tags = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM rom_tags`
        return {
          roms: roms[0]!.n,
          reviews: reviews[0]!.n,
          tags: tags[0]!.n
        }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.roms).toBe(2)
    expect(result.reviews).toBe(1)
    expect(result.tags).toBe(2)
  })
})

describe("GameCatalog review decisions", () => {
  test("confirmMatch links the existing game and removes the queue item", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        const outcome = unmatched("d", "/roms/hacks/match.sfc")
        yield* sql`INSERT INTO games (id, title, system) VALUES (42, 'Match', 'snes')`
        yield* catalog.persistImport([outcome])
        yield* catalog.confirmMatch(outcome.sha1, 42 as never, [tag("source:romhack")])
        return {
          game: yield* sql<{ gameId: number | null }>`SELECT game_id AS "gameId" FROM roms`,
          reviews: yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM import_review`
        }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.game[0]!.gameId).toBe(42)
    expect(result.reviews[0]!.n).toBe(0)
  })

  test("tag records tags and removes the queue item", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        const outcome = unmatched("e", "/roms/homebrew/demo.sfc")
        yield* catalog.persistImport([outcome])
        yield* catalog.tag(outcome.sha1, [tag("source:homebrew")])
        return {
          tags: yield* sql<{ tag: string }>`SELECT tag FROM rom_tags`,
          reviews: yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM import_review`
        }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.tags).toEqual([{ tag: "source:homebrew" }])
    expect(result.reviews[0]!.n).toBe(0)
  })

  test("confirmStandalone preserves blob identity, records the proposal, and does not reopen", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const catalog = yield* GameCatalog
        const sql = yield* Client.SqlClient
        const outcome = unmatched("c", "/roms/hacks/kaizo.sfc")
        yield* catalog.persistImport([outcome])
        yield* catalog.confirmStandalone(outcome.sha1, "Kaizo", [tag("source:romhack")])
        yield* catalog.persistImport([outcome])
        return {
          rom: yield* sql<{ sha1: string; canonicalSha1: string; gameId: number | null }>`
            SELECT sha1, canonical_sha1 AS "canonicalSha1", game_id AS "gameId" FROM roms`,
          reviews: yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM import_review`,
          decisions: yield* sql<{ proposedTags: string; title: string; tags: string }>`
            SELECT proposed_tags AS "proposedTags", title, confirmed_tags AS tags FROM review_decisions`
        }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.rom[0]).toMatchObject({ sha1: sha("c"), canonicalSha1: sha("c") })
    expect(result.rom[0]!.gameId).not.toBeNull()
    expect(result.reviews[0]!.n).toBe(0)
    expect(JSON.parse(result.decisions[0]!.proposedTags)).toEqual(["source:romhack"])
    expect(result.decisions[0]!.title).toBe("Kaizo")
    expect(JSON.parse(result.decisions[0]!.tags)).toEqual(["source:romhack"])
  })
})

const sha1Arb = fc.stringMatching(/^[a-f0-9]{40}$/)
const systemSlugArb = fc.constantFrom("nes", "snes", "gb", "gbc", "gba", "genesis")
  .map(SystemSlug.make)
const tagArb = fc.tuple(
  fc.stringMatching(/^[a-z]+$/).filter((s) => s.length > 0),
  fc.stringMatching(/^[a-z0-9_-]+$/).filter((s) => s.length > 0)
).map(([ns, v]) => `${ns}:${v}`)
const sourcePathArb = fc.stringMatching(/^\/[a-z0-9._\-/]{1,40}$/).map(AbsolutePath.make)

const matchedArb: fc.Arbitrary<Matched> = fc.record({
  _tag: fc.constant("Matched" as const),
  sha1: sha1Arb as fc.Arbitrary<Sha1>,
  canonicalSha1: sha1Arb as fc.Arbitrary<Sha1>,
  encoding: fc.constantFrom("raw" as const, "zip" as const, "chd" as const),
  system: systemSlugArb,
  sourcePath: sourcePathArb,
  sizeBytes: fc.integer({ min: 0, max: 2 ** 32 }).map(ByteSize.make),
  canonicalName: fc.string({ minLength: 1, maxLength: 60 }),
  tags: fc.array(tagArb as fc.Arbitrary<TagString>, { maxLength: 5 })
})

const unmatchedArb: fc.Arbitrary<Unmatched> = fc.record({
  _tag: fc.constant("Unmatched" as const),
  sha1: sha1Arb as fc.Arbitrary<Sha1>,
  canonicalSha1: sha1Arb as fc.Arbitrary<Sha1>,
  encoding: fc.constantFrom("raw" as const, "zip" as const, "chd" as const),
  sourcePath: sourcePathArb,
  system: systemSlugArb,
  sizeBytes: fc.integer({ min: 0, max: 2 ** 32 }).map(ByteSize.make),
  proposedTags: fc.array(tagArb as fc.Arbitrary<TagString>, { maxLength: 5 })
})

const outcomesArb: fc.Arbitrary<ReadonlyArray<ImportOutcome>> = fc
  .array(fc.oneof(matchedArb, unmatchedArb), { maxLength: 8 })
  .map((xs) => {
    const seen = new Set<string>()
    return xs.filter((o) => (seen.has(o.sha1) ? false : (seen.add(o.sha1), true)))
  })

describe("GameCatalog.persistImport — invariant", () => {
  fcTest.prop([outcomesArb])(
    "exactly one of {roms has a canonical name, import_review row} per sha1",
    async (outcomes) => {
      const result = await Effect.runPromise(
        Effect.gen(function*() {
          const catalog = yield* GameCatalog
          const sql = yield* Client.SqlClient
          yield* catalog.persistImport(outcomes)
          const romsRows = yield* sql<{ sha1: string; title: string | null }>`
            SELECT sha1, display_name_override AS "title" FROM roms
          `
          const reviewRows = yield* sql<{ sha1: string }>`SELECT sha1 FROM import_review`
          return { romsRows, reviewRows }
        }).pipe(Effect.provide(TestLayer))
      )

      // Identified shows as a canonical name on the rom, which is what a DAT
      // actually gives us.
      const romMatched = new Set(
        result.romsRows.filter((r) => r.title !== null).map((r) => r.sha1)
      )
      const reviewed = new Set(result.reviewRows.map((r) => r.sha1))

      outcomes.forEach((o) => {
        const inRomMatched = romMatched.has(o.sha1)
        const inReview = reviewed.has(o.sha1)
        expect(inRomMatched !== inReview).toBe(true)
        if (o._tag === "Matched") {
          expect(inRomMatched).toBe(true)
          expect(inReview).toBe(false)
        } else {
          expect(inRomMatched).toBe(false)
          expect(inReview).toBe(true)
        }
      })
    }
  )
})
