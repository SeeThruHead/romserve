import { test as fcTest } from "@fast-check/vitest"
import { Effect, Layer } from "effect"
import * as fc from "fast-check"
import { describe, expect, test } from "vitest"
import { CandidateSource } from "./CandidateSource.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { Candidate } from "./schema/candidate.ts"
import type { SmartCollectionRow } from "./schema/collection.ts"
import type { Layout } from "./schema/layout.ts"
import type { CollectionId } from "./schema/primitives.ts"
import type { QueryNode } from "./schema/query.ts"
import { SmartCollectionEngine } from "./SmartCollectionEngine.ts"
import type { CollectionCycle } from "./SmartCollectionEngine.ts"
import { migrations as collectionsMigrations } from "./sql/migrations/index.ts"
import * as TestDatabase from "./testing/database.ts"

const layout: Layout = {
  defaults: {
    folderTemplate: "/roms/{system}/",
    filenameTemplate: "{title}.{ext}",
    allowedFormats: null,
    convertFrom: null
  },
  systems: {},
  systemAliases: {},
  ordinalFolders: false,
  sidecars: [],
  sanitize: "none"
}

const candidate = (
  n: number,
  overrides: Partial<Candidate> = {}
): Candidate => ({
  sha1: String(n).padStart(40, "0"),
  gameId: n,
  system: "snes",
  title: `Game ${n}`,
  format: "sfc",
  region: "usa",
  sizeBytes: 1000,
  ratingIgdb: 10 - (n % 10),
  ratingMoby: null,
  ratingUser: null,
  tags: [],
  favorited: false,
  status: null,
  ...overrides
})

const collection = (
  id: number,
  query: QueryNode,
  overrides: Partial<SmartCollectionRow> = {}
): SmartCollectionRow => ({
  id: id as CollectionId,
  name: `collection ${id}`,
  query,
  sourceId: null,
  layout,
  path: `/mnt/${id}`,
  materialization: "materialized",
  seed: 1,
  systemWeights: {},
  genreWeights: {},
  ...overrides
})

const harness = (candidates: ReadonlyArray<Candidate>) =>
  SmartCollectionEngine.Default.pipe(
    Layer.provideMerge(CandidateSource.fromArray(candidates)),
    Layer.provideMerge(SmartCollectionRepository.Default),
    Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
    Layer.provideMerge(TestDatabase.memory)
  )

const runWith = <A, E>(
  candidates: ReadonlyArray<Candidate>,
  rows: ReadonlyArray<SmartCollectionRow>,
  effect: Effect.Effect<A, E, SmartCollectionEngine | SmartCollectionRepository>
) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository
      yield* Effect.forEach(rows, (row) => repository.upsert(row))
      return yield* effect
    }).pipe(Effect.provide(harness(candidates))) as Effect.Effect<A, E>
  )

const resolve = (id: number) =>
  Effect.gen(function*() {
    const engine = yield* SmartCollectionEngine
    return yield* engine.resolve(id as CollectionId)
  })

describe("SmartCollectionEngine", () => {
  test("resolves a filter to a deterministic, ordered list", async () => {
    const candidates = [
      candidate(1, { system: "snes" }),
      candidate(2, { system: "gb" }),
      candidate(3, { system: "snes" })
    ]
    const row = collection(1, {
      filters: [{ _tag: "System", systems: ["snes"] }],
      operators: []
    })

    const first = await runWith(candidates, [row], resolve(1))
    const second = await runWith(candidates, [row], resolve(1))

    expect(first.map((c) => c.system)).toEqual(["snes", "snes"])
    expect(second.map((c) => c.sha1)).toEqual(first.map((c) => c.sha1))
  })

  test("filters compose: system + tag + rating + library status", async () => {
    const candidates = [
      candidate(1, {
        system: "snes",
        tags: ["genre:rpg"],
        ratingIgdb: 9,
        status: "playing"
      }),
      candidate(2, { system: "snes", tags: ["genre:rpg"], ratingIgdb: 4, status: "playing" }),
      candidate(3, { system: "gb", tags: ["genre:rpg"], ratingIgdb: 9, status: "playing" }),
      candidate(4, { system: "snes", tags: ["genre:puzzle"], ratingIgdb: 9, status: "playing" }),
      candidate(5, { system: "snes", tags: ["genre:rpg"], ratingIgdb: 9, status: "finished" })
    ]
    const row = collection(1, {
      filters: [
        { _tag: "System", systems: ["snes"] },
        { _tag: "Tag", tags: ["genre:rpg"], mode: "all" },
        { _tag: "Rating", source: "igdb", min: 7, max: null },
        { _tag: "LibraryStatus", statuses: ["playing"] }
      ],
      operators: []
    })

    const result = await runWith(candidates, [row], resolve(1))
    expect(result.map((c) => c.gameId)).toEqual([1])
  })

  test("top-N per system applies across a multi-system collection", async () => {
    const candidates = [
      ...[1, 2, 3].map((n) => candidate(n, { system: "snes", ratingIgdb: 10 - n })),
      ...[4, 5, 6].map((n) => candidate(n, { system: "gb", ratingIgdb: 10 - n }))
    ]
    const row = collection(1, {
      filters: [],
      operators: [{ _tag: "TopN", n: 2, perSystem: true }]
    })

    const result = await runWith(candidates, [row], resolve(1))
    const bySystem = result.reduce<Record<string, number>>((acc, c) => {
      acc[c.system] = (acc[c.system] ?? 0) + 1
      return acc
    }, {})

    expect(bySystem).toEqual({ snes: 2, gb: 2 })
  })

  test("a sourced collection resolves against its parent's output, not the store", async () => {
    const candidates = [
      candidate(1, { system: "snes" }),
      candidate(2, { system: "gb" }),
      candidate(3, { system: "gba" })
    ]
    const parent = collection(1, {
      filters: [{ _tag: "System", systems: ["snes", "gb"] }],
      operators: []
    })
    const child = collection(2, { filters: [], operators: [] }, {
      sourceId: 1 as CollectionId
    })

    const result = await runWith(candidates, [parent, child], resolve(2))
    expect(result.map((c) => c.system).toSorted()).toEqual(["gb", "snes"])
  })

  test("arbitrary nesting depth resolves", async () => {
    const candidates = [1, 2, 3, 4].map((n) =>
      candidate(n, { system: n === 4 ? "gba" : "snes", ratingIgdb: 10 - n })
    )
    const rows = [
      collection(1, { filters: [{ _tag: "System", systems: ["snes"] }], operators: [] }),
      collection(2, {
        filters: [{ _tag: "Rating", source: "igdb", min: 8, max: null }],
        operators: []
      }, { sourceId: 1 as CollectionId }),
      collection(3, { filters: [], operators: [{ _tag: "TopN", n: 1, perSystem: false }] }, {
        sourceId: 2 as CollectionId
      })
    ]

    const result = await runWith(candidates, rows, resolve(3))
    expect(result).toHaveLength(1)
    expect(result[0]!.gameId).toBe(1)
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
    const candidates = Array.from({ length: 10 }, (_, i) => candidate(i + 1))

    const parent = collection(1, { filters: [], operators: [] })
    const first = collection(2, {
      filters: [],
      operators: [{ _tag: "TopN", n: 5, perSystem: false }]
    }, { sourceId: 1 as CollectionId })
    const second = collection(3, {
      filters: [{ _tag: "NotIn", collectionId: 2 as CollectionId }],
      operators: []
    }, { sourceId: 1 as CollectionId })

    const rows = [parent, first, second]
    const parentResult = await runWith(candidates, rows, resolve(1))
    const firstResult = await runWith(candidates, rows, resolve(2))
    const secondResult = await runWith(candidates, rows, resolve(3))

    const firstKeys = new Set(firstResult.map((c) => c.sha1))
    const secondKeys = new Set(secondResult.map((c) => c.sha1))

    expect([...firstKeys].filter((k) => secondKeys.has(k))).toEqual([])
    expect(firstKeys.size + secondKeys.size).toBe(parentResult.length)
    expect([...firstKeys, ...secondKeys].toSorted()).toEqual(
      parentResult.map((c) => c.sha1).toSorted()
    )
  })

  test("Fit(bytes) never exceeds the budget", async () => {
    const candidates = Array.from({ length: 10 }, (_, i) => candidate(i + 1, { sizeBytes: 300 }))
    const row = collection(1, {
      filters: [],
      operators: [{ _tag: "Fit", bytes: 1000 }]
    })

    const result = await runWith(candidates, [row], resolve(1))
    expect(result.reduce((sum, c) => sum + c.sizeBytes, 0)).toBeLessThanOrEqual(1000)
    expect(result).toHaveLength(3)
  })

  describe("seeded selection", () => {
    const candidates = Array.from({ length: 20 }, (_, i) => candidate(i + 1))
    const shuffle = (seed: number) =>
      collection(1, { filters: [], operators: [{ _tag: "Shuffle", keepPinned: false }] }, { seed })

    test("the same seed produces identical output across runs", async () => {
      const a = await runWith(candidates, [shuffle(7)], resolve(1))
      const b = await runWith(candidates, [shuffle(7)], resolve(1))
      expect(a.map((c) => c.sha1)).toEqual(b.map((c) => c.sha1))
    })

    test("a different seed produces different output", async () => {
      const a = await runWith(candidates, [shuffle(7)], resolve(1))
      const b = await runWith(candidates, [shuffle(8)], resolve(1))
      expect(a.map((c) => c.sha1)).not.toEqual(b.map((c) => c.sha1))
    })

    test("keepPinned holds favorites and in-progress games at the front", async () => {
      const withPins = [
        candidate(1, { favorited: true }),
        candidate(2, { status: "playing" }),
        ...Array.from({ length: 18 }, (_, i) => candidate(i + 3))
      ]
      const row = collection(1, {
        filters: [],
        operators: [{ _tag: "Shuffle", keepPinned: true }]
      }, { seed: 3 })

      const result = await runWith(withPins, [row], resolve(1))
      expect(result.slice(0, 2).map((c) => c.gameId).toSorted()).toEqual([1, 2])
    })
  })

  describe("resolution is a pure function", () => {
    const candidateArb = fc.integer({ min: 1, max: 200 }).map((n) =>
      candidate(n, {
        system: n % 3 === 0 ? "gb" : n % 3 === 1 ? "snes" : "gba",
        sizeBytes: 100 + (n % 7) * 50,
        favorited: n % 11 === 0
      })
    )

    fcTest.prop([
      fc.uniqueArray(candidateArb, { minLength: 1, maxLength: 40, selector: (c) => c.sha1 }),
      fc.integer({ min: 0, max: 2 ** 31 - 1 })
    ])(
      "the same library and seed always resolve to the same list",
      async (candidates, seed) => {
        const row = collection(1, {
          filters: [],
          operators: [{ _tag: "Shuffle", keepPinned: true }, {
            _tag: "TopN",
            n: 10,
            perSystem: true
          }]
        }, { seed })

        const first = await runWith(candidates, [row], resolve(1))
        const second = await runWith(candidates, [row], resolve(1))

        expect(first.map((c) => c.sha1)).toEqual(second.map((c) => c.sha1))
      }
    )
  })
})
