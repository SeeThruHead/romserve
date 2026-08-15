import { Effect, Layer, Option } from "effect"
import { describe, expect, test } from "vitest"
import type { MaterializedCollectionRow } from "../schema/collection.ts"
import type { Layout } from "../schema/layout.ts"
import type { CollectionId } from "../schema/primitives.ts"
import { migrations as collectionsMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { AbsolutePath, Count, PathTemplate, Seed, SystemSlug, Weight } from "../values.ts"
import { SmartCollectionRepository } from "./SmartCollectionRepository.ts"

const TestLayer = SmartCollectionRepository.Default.pipe(
  Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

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

const idA = 1 as CollectionId
const idB = 2 as CollectionId

const collectionA: MaterializedCollectionRow = {
  id: idA,
  name: "MiSTer",
  query: {
    filters: [{ _tag: "System", systems: [SystemSlug.make("snes"), SystemSlug.make("genesis")] }],
    operators: [{ _tag: "TopN", n: Count.make(100), perSystem: true }]
  },
  sourceId: null,
  layout,
  path: AbsolutePath.make("/mnt/mister"),
  materialization: "materialized" as const,
  seed: Seed.make(7),
  systemWeights: { [SystemSlug.make("snes")]: Weight.make(2) },
  genreWeights: {}
}

const run = <A, E>(effect: Effect.Effect<A, E, SmartCollectionRepository>) =>
  Effect.runPromise(effect.pipe(Effect.provide(TestLayer)))

const runFlip = <A, E>(effect: Effect.Effect<A, E, SmartCollectionRepository>) =>
  Effect.runPromise(Effect.flip(effect).pipe(Effect.provide(TestLayer)))

const row = (
  id: number,
  overrides: Partial<MaterializedCollectionRow> = {}
): MaterializedCollectionRow => ({
  ...collectionA,
  id: id as CollectionId,
  name: `collection ${id}`,
  path: AbsolutePath.make(`/mnt/${id}`),
  ...overrides
})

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
        systems: [SystemSlug.make("snes"), SystemSlug.make("genesis")]
      })
    }
  })

  test("upsert on an existing id replaces the row (idempotent)", async () => {
    const updated: MaterializedCollectionRow = {
      ...collectionA,
      name: "MiSTer FPGA",
      seed: Seed.make(99)
    }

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
      yield* repo.upsert({
        ...collectionA,
        id: idB,
        name: "Pocket",
        path: AbsolutePath.make("/mnt/pocket")
      })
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
    const child: MaterializedCollectionRow = {
      ...collectionA,
      id: idB,
      name: "MiSTer, RPGs only",
      sourceId: idA,
      path: AbsolutePath.make("/mnt/mister-rpg")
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

describe("references between collections", () => {
  const referencing = (id: number, references: number) =>
    row(id, {
      query: {
        filters: [{ _tag: "NotIn", collectionId: references as CollectionId }],
        operators: []
      }
    })

  // A NotIn lives inside the query JSON, where the foreign key system cannot
  // see it. Without a ref table, deleting the referenced collection succeeds
  // and the break only shows up at the next projection.
  test("deleting a collection another one references is refused", async () => {
    const failure = await runFlip(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(row(1))
        yield* repository.upsert(referencing(2, 1))
        return yield* repository.deleteById(1 as CollectionId)
      })
    )

    expect((failure as { _tag: string })._tag).toBe("CollectionInUse")
  })

  test("a collection nobody references still deletes", async () => {
    const remaining = await run(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(row(1))
        yield* repository.deleteById(1 as CollectionId)
        return yield* repository.list()
      })
    )

    expect(remaining).toEqual([])
  })

  test("rewriting the query to drop the reference releases it", async () => {
    const remaining = await run(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(row(1))
        yield* repository.upsert(referencing(2, 1))
        yield* repository.upsert(row(2))
        yield* repository.deleteById(1 as CollectionId)
        return yield* repository.list()
      })
    )

    expect(remaining.map((r) => r.id)).toEqual([2])
  })

  test("a sourceId is a reference too", async () => {
    const failure = await runFlip(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(row(1))
        yield* repository.upsert(row(2, { sourceId: 1 as CollectionId }))
        return yield* repository.deleteById(1 as CollectionId)
      })
    )

    expect((failure as { _tag: string })._tag).toBe("CollectionInUse")
  })
})
