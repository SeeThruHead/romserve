import { Effect, Layer, Option } from "effect"
import { describe, expect, test } from "vitest"
import type { SmartCollectionRow } from "../schema/collection.ts"
import type { Layout } from "../schema/layout.ts"
import type { CollectionId } from "../schema/primitives.ts"
import { migrations as collectionsMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testing/database.ts"
import { SmartCollectionRepository } from "./SmartCollectionRepository.ts"

const TestLayer = SmartCollectionRepository.Default.pipe(
  Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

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

const idA = 1 as CollectionId
const idB = 2 as CollectionId

const collectionA: SmartCollectionRow = {
  id: idA,
  name: "MiSTer",
  query: {
    filters: [{ _tag: "System", systems: ["snes", "genesis"] }],
    operators: [{ _tag: "TopN", n: 100, perSystem: true }]
  },
  sourceId: null,
  layout,
  path: "/mnt/mister",
  materialization: "virtual",
  seed: 7,
  systemWeights: { snes: 2 },
  genreWeights: {}
}

const run = <A, E>(effect: Effect.Effect<A, E, SmartCollectionRepository>) =>
  Effect.runPromise(effect.pipe(Effect.provide(TestLayer)))

describe("SmartCollectionRepository", () => {
  test("upsert → findById round-trips the row, JSON columns included", async () => {
    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      yield* repo.upsert(collectionA)
      return yield* repo.findById(idA)
    }))

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) {
      expect(result.value).toEqual(collectionA)
      expect(result.value.query.filters[0]).toEqual({
        _tag: "System",
        systems: ["snes", "genesis"]
      })
    }
  })

  test("upsert on an existing id replaces the row (idempotent)", async () => {
    const updated: SmartCollectionRow = { ...collectionA, name: "MiSTer FPGA", seed: 99 }

    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      yield* repo.upsert(collectionA)
      yield* repo.upsert(updated)
      return yield* repo.findById(idA)
    }))

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) expect(result.value).toEqual(updated)
  })

  test("findById on a missing id returns Option.none", async () => {
    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      return yield* repo.findById(idB)
    }))

    expect(result).toEqual(Option.none())
  })

  test("list returns every row ordered by id", async () => {
    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      yield* repo.upsert({ ...collectionA, id: idB, name: "Pocket", path: "/mnt/pocket" })
      yield* repo.upsert(collectionA)
      return yield* repo.list()
    }))

    expect(result.map((c) => c.id)).toEqual([idA, idB])
  })

  test("deleteById removes the row", async () => {
    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      yield* repo.upsert(collectionA)
      yield* repo.deleteById(idA)
      return yield* repo.findById(idA)
    }))

    expect(result).toEqual(Option.none())
  })

  test("a collection sourced from another persists the reference", async () => {
    const child: SmartCollectionRow = {
      ...collectionA,
      id: idB,
      name: "MiSTer, RPGs only",
      sourceId: idA,
      path: "/mnt/mister-rpg"
    }

    const result = await run(Effect.gen(function*() {
      const repo = yield* SmartCollectionRepository
      yield* repo.upsert(collectionA)
      yield* repo.upsert(child)
      return yield* repo.findById(idB)
    }))

    expect(Option.isSome(result)).toBe(true)
    if (Option.isSome(result)) expect(result.value.sourceId).toBe(idA)
  })

  test("upsert rejects a Fit operator on a virtual collection before hitting SQL", async () => {
    const invalid = {
      ...collectionA,
      query: { filters: [], operators: [{ _tag: "Fit" as const, bytes: 1024 }] }
    }

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* SmartCollectionRepository
        yield* repo.upsert(invalid)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })

  test("upsert rejects a non-positive id before hitting SQL", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* SmartCollectionRepository
        yield* repo.upsert({ ...collectionA, id: 0 as CollectionId })
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
