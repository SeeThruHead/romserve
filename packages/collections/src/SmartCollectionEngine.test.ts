import { test as fcTest } from "@fast-check/vitest"
import {
  AbsolutePath,
  ByteSize,
  Count,
  PathTemplate,
  Rating,
  Region,
  RomFormat,
  Seed,
  Sha1,
  SystemSlug,
  TagString
} from "@romserve/kernel"
import { Effect, Layer } from "effect"
import * as fc from "fast-check"
import { describe, expect, test } from "vitest"
import { Library } from "./Library.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { MaterializedCollectionRow } from "./schema/collection.ts"
import type { Layout } from "./schema/layout.ts"
import { noRatings } from "./schema/library-entry.ts"
import type { LibraryEntry } from "./schema/library-entry.ts"
import type { CollectionId } from "./schema/primitives.ts"
import type { MaterializedQuery } from "./schema/query.ts"
import { SmartCollectionEngine } from "./SmartCollectionEngine.ts"
import type { CollectionCycle } from "./SmartCollectionEngine.ts"
import { migrations as collectionsMigrations } from "./sql/migrations/index.ts"
import * as TestDatabase from "./testing/database.ts"

const layout: Layout = {
  defaults: {
    folderTemplate: PathTemplate.make("/roms/{system}/"),
    filenameTemplate: PathTemplate.make("{title}.{ext}"),
    allowedFormats: null,
    convertFrom: null
  },
  systems: {},
  systemAliases: {},
  ordinalFolders: false,
  sidecars: [],
  sanitize: "none"
}

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const entry = (
  n: number,
  overrides: Partial<LibraryEntry> = {}
): LibraryEntry => ({
  sha1: Sha1.make(String(n).padStart(40, "0")),
  system: SystemSlug.make("snes"),
  title: `Game ${n}`,
  format: RomFormat.make("sfc"),
  region: Region.make("usa"),
  sizeBytes: ByteSize.make(1000),
  ratings: { igdb: Rating.make(10 - (n % 10)), moby: null, user: null },
  tags: [],
  favorited: false,
  status: null,
  ...overrides
})

const collection = (
  id: number,
  query: MaterializedQuery,
  overrides: Partial<MaterializedCollectionRow> = {}
): MaterializedCollectionRow => ({
  id: id as CollectionId,
  name: `collection ${id}`,
  query,
  sourceId: null,
  layout,
  path: AbsolutePath.make(`/mnt/${id}`),
  materialization: "materialized" as const,
  seed: Seed.make(1),
  systemWeights: {},
  genreWeights: {},
  ...overrides
})

const harness = (entries: ReadonlyArray<LibraryEntry>) =>
  SmartCollectionEngine.Default.pipe(
    Layer.provideMerge(Library.fixed(entries)),
    Layer.provideMerge(SmartCollectionRepository.Default),
    Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
    Layer.provideMerge(TestDatabase.memory)
  )

const runWith = <A, E>(
  entries: ReadonlyArray<LibraryEntry>,
  rows: ReadonlyArray<MaterializedCollectionRow>,
  effect: Effect.Effect<A, E, SmartCollectionEngine | SmartCollectionRepository>
) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository
      yield* Effect.forEach(rows, (row) => repository.upsert(row))
      return yield* effect
    }).pipe(Effect.provide(harness(entries))) as Effect.Effect<A, E>
  )

const resolve = (id: number) =>
  Effect.gen(function*() {
    const engine = yield* SmartCollectionEngine
    return yield* engine.resolve(id as CollectionId)
  })

describe("SmartCollectionEngine", () => {
  test("resolves a filter to a deterministic, ordered list", async () => {
    const entries = [
      entry(1, { system: SystemSlug.make("snes") }),
      entry(2, { system: SystemSlug.make("gb") }),
      entry(3, { system: SystemSlug.make("snes") })
    ]
    const row = collection(1, {
      filters: [{ _tag: "System", systems: [SystemSlug.make("snes")] }],
      operators: []
    })

    const first = await runWith(entries, [row], resolve(1))
    const second = await runWith(entries, [row], resolve(1))

    expect(first.map((c) => c.system)).toEqual(["snes", "snes"])
    expect(second.map((c) => c.sha1)).toEqual(first.map((c) => c.sha1))
  })

  test("filters compose: system + tag + rating + library status", async () => {
    const entries = [
      entry(1, {
        system: SystemSlug.make("snes"),
        tags: [TagString.make("genre:rpg")],
        ratings: { ...noRatings, igdb: Rating.make(9) },
        status: "playing"
      }),
      entry(2, {
        system: SystemSlug.make("snes"),
        tags: [TagString.make("genre:rpg")],
        ratings: { ...noRatings, igdb: Rating.make(4) },
        status: "playing"
      }),
      entry(3, {
        system: SystemSlug.make("gb"),
        tags: [TagString.make("genre:rpg")],
        ratings: { ...noRatings, igdb: Rating.make(9) },
        status: "playing"
      }),
      entry(4, {
        system: SystemSlug.make("snes"),
        tags: [TagString.make("genre:puzzle")],
        ratings: { ...noRatings, igdb: Rating.make(9) },
        status: "playing"
      }),
      entry(5, {
        system: SystemSlug.make("snes"),
        tags: [TagString.make("genre:rpg")],
        ratings: { ...noRatings, igdb: Rating.make(9) },
        status: "finished"
      })
    ]
    const row = collection(1, {
      filters: [
        { _tag: "System", systems: [SystemSlug.make("snes")] },
        { _tag: "Tag", tags: [TagString.make("genre:rpg")], mode: "all" },
        { _tag: "Rating", source: "igdb", min: Rating.make(7), max: null },
        { _tag: "LibraryStatus", statuses: ["playing"] }
      ],
      operators: []
    })

    const result = await runWith(entries, [row], resolve(1))
    expect(result.map((c) => c.sha1)).toEqual([sha(1)])
  })

  test("top-N per system applies across a multi-system collection", async () => {
    const entries = [
      ...[1, 2, 3].map((n) =>
        entry(n, {
          system: SystemSlug.make("snes"),
          ratings: { ...noRatings, igdb: Rating.make(10 - n) }
        })
      ),
      ...[4, 5, 6].map((n) =>
        entry(n, {
          system: SystemSlug.make("gb"),
          ratings: { ...noRatings, igdb: Rating.make(10 - n) }
        })
      )
    ]
    const row = collection(1, {
      filters: [],
      operators: [{ _tag: "TopN", n: Count.make(2), perSystem: true }]
    })

    const result = await runWith(entries, [row], resolve(1))
    const bySystem = result.reduce<Record<string, number>>((acc, c) => {
      acc[c.system] = (acc[c.system] ?? 0) + 1
      return acc
    }, {})

    expect(bySystem).toEqual({ snes: 2, gb: 2 })
  })

  test("a sourced collection resolves against its parent's output, not the store", async () => {
    const entries = [
      entry(1, { system: SystemSlug.make("snes") }),
      entry(2, { system: SystemSlug.make("gb") }),
      entry(3, { system: SystemSlug.make("gba") })
    ]
    const parent = collection(1, {
      filters: [{ _tag: "System", systems: [SystemSlug.make("snes"), SystemSlug.make("gb")] }],
      operators: []
    })
    const child = collection(2, { filters: [], operators: [] }, {
      sourceId: 1 as CollectionId
    })

    const result = await runWith(entries, [parent, child], resolve(2))
    expect(result.map((c) => c.system).toSorted()).toEqual(["gb", "snes"])
  })

  test("arbitrary nesting depth resolves", async () => {
    const entries = [1, 2, 3, 4].map((n) =>
      entry(n, {
        system: SystemSlug.make(n === 4 ? "gba" : "snes"),
        ratings: { ...noRatings, igdb: Rating.make(10 - n) }
      })
    )
    const rows = [
      collection(1, {
        filters: [{ _tag: "System", systems: [SystemSlug.make("snes")] }],
        operators: []
      }),
      collection(2, {
        filters: [{ _tag: "Rating", source: "igdb", min: Rating.make(8), max: null }],
        operators: []
      }, { sourceId: 1 as CollectionId }),
      collection(3, {
        filters: [],
        operators: [{ _tag: "TopN", n: Count.make(1), perSystem: false }]
      }, {
        sourceId: 2 as CollectionId
      })
    ]

    const result = await runWith(entries, rows, resolve(3))
    expect(result).toHaveLength(1)
    expect(result[0]!.sha1).toBe(sha(1))
  })

  test("a cycle fails with a typed error naming the participating ids", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(collection(1, { filters: [], operators: [] }))
        yield* repository.upsert(
          collection(2, { filters: [], operators: [] }, { sourceId: 1 as CollectionId })
        )
        yield* repository.upsert(
          collection(1, { filters: [], operators: [] }, { sourceId: 2 as CollectionId })
        )
        const engine = yield* SmartCollectionEngine
        return yield* engine.resolve(1 as CollectionId)
      }).pipe(Effect.provide(harness([]))) as Effect.Effect<unknown, CollectionCycle>
    )

    expect(exit._tag).toBe("Failure")
    if (exit._tag === "Failure") {
      const error = String(exit.cause)
      expect(error).toContain("collection cycle")
      expect(error).toContain("1")
      expect(error).toContain("2")
    }
  })

  test("NotIn partitions a parent into two disjoint halves whose union is the parent", async () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i + 1))

    const parent = collection(1, { filters: [], operators: [] })
    const first = collection(2, {
      filters: [],
      operators: [{ _tag: "TopN", n: Count.make(5), perSystem: false }]
    }, { sourceId: 1 as CollectionId })
    const second = collection(3, {
      filters: [{ _tag: "NotIn", collectionId: 2 as CollectionId }],
      operators: []
    }, { sourceId: 1 as CollectionId })

    const rows = [parent, first, second]
    const parentResult = await runWith(entries, rows, resolve(1))
    const firstResult = await runWith(entries, rows, resolve(2))
    const secondResult = await runWith(entries, rows, resolve(3))

    const firstKeys = new Set(firstResult.map((c) => c.sha1))
    const secondKeys = new Set(secondResult.map((c) => c.sha1))

    expect([...firstKeys].filter((k) => secondKeys.has(k))).toEqual([])
    expect(firstKeys.size + secondKeys.size).toBe(parentResult.length)
    expect([...firstKeys, ...secondKeys].toSorted()).toEqual(
      parentResult.map((c) => c.sha1).toSorted()
    )
  })

  test("Fit(bytes) never exceeds the budget", async () => {
    const entries = Array.from(
      { length: 10 },
      (_, i) => entry(i + 1, { sizeBytes: ByteSize.make(300) })
    )
    const row = collection(1, {
      filters: [],
      operators: [{ _tag: "Fit", bytes: ByteSize.make(1000) }]
    })

    const result = await runWith(entries, [row], resolve(1))
    expect(result.reduce((sum, c) => sum + c.sizeBytes, 0)).toBeLessThanOrEqual(1000)
    expect(result).toHaveLength(3)
  })

  describe("seeded selection", () => {
    const entries = Array.from({ length: 20 }, (_, i) => entry(i + 1))
    const shuffle = (seed: Seed) =>
      collection(1, { filters: [], operators: [{ _tag: "Shuffle", keepPinned: false }] }, {
        seed: Seed.make(seed)
      })

    test("the same seed produces identical output across runs", async () => {
      const a = await runWith(entries, [shuffle(Seed.make(7))], resolve(1))
      const b = await runWith(entries, [shuffle(Seed.make(7))], resolve(1))
      expect(a.map((c) => c.sha1)).toEqual(b.map((c) => c.sha1))
    })

    test("a different seed produces different output", async () => {
      const a = await runWith(entries, [shuffle(Seed.make(7))], resolve(1))
      const b = await runWith(entries, [shuffle(Seed.make(8))], resolve(1))
      expect(a.map((c) => c.sha1)).not.toEqual(b.map((c) => c.sha1))
    })

    test("keepPinned holds favorites and in-progress games at the front", async () => {
      const withPins = [
        entry(1, { favorited: true }),
        entry(2, { status: "playing" }),
        ...Array.from({ length: 18 }, (_, i) => entry(i + 3))
      ]
      const row = collection(1, {
        filters: [],
        operators: [{ _tag: "Shuffle", keepPinned: true }]
      }, { seed: Seed.make(3) })

      const result = await runWith(withPins, [row], resolve(1))
      expect(result.slice(0, 2).map((c) => c.sha1).toSorted()).toEqual([sha(1), sha(2)].toSorted())
    })
  })

  describe("resolution is a pure function", () => {
    const candidateArb = fc.integer({ min: 1, max: 200 }).map((n) =>
      entry(n, {
        system: SystemSlug.make(n % 3 === 0 ? "gb" : n % 3 === 1 ? "snes" : "gba"),
        sizeBytes: ByteSize.make(100 + (n % 7) * 50),
        favorited: n % 11 === 0
      })
    )

    fcTest.prop([
      fc.uniqueArray(candidateArb, { minLength: 1, maxLength: 40, selector: (c) => c.sha1 }),
      fc.integer({ min: 0, max: 2 ** 31 - 1 })
    ])(
      "the same library and seed always resolve to the same list",
      async (entries, seed) => {
        const row = collection(1, {
          filters: [],
          operators: [{ _tag: "Shuffle", keepPinned: true }, {
            _tag: "TopN",
            n: Count.make(10),
            perSystem: true
          }]
        }, { seed: Seed.make(seed) })

        const first = await runWith(entries, [row], resolve(1))
        const second = await runWith(entries, [row], resolve(1))

        expect(first.map((c) => c.sha1)).toEqual(second.map((c) => c.sha1))
      }
    )
  })
})
