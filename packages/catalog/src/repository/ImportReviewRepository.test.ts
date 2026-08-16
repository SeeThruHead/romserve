import { Effect, Layer, Option } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import { describe, expect, test } from "vitest"
import { Iso8601, Sha1 } from "../schema/primitives.ts"
import type { TagString } from "../schema/primitives.ts"
import type { ImportReview } from "../schema/rows.ts"
import { migrations as catalogMigrations } from "../sql/migrations/index.ts"
import * as TestDatabase from "../testDatabase.test-support.ts"
import { AbsolutePath, SystemSlug } from "../values.ts"
import { ImportReviewRepository } from "./ImportReviewRepository.ts"

const TestLayer = ImportReviewRepository.Default.pipe(
  Layer.provideMerge(TestDatabase.migratorFor(catalogMigrations)),
  Layer.provideMerge(TestDatabase.memory)
)

const sha1A = "a".repeat(40) as Sha1
const sha1B = "b".repeat(40) as Sha1

const insertA: Omit<ImportReview, "id"> = {
  sha1: sha1A,
  sourcePath: AbsolutePath.make("/roms/hacks/kaizo.sfc"),
  proposedSystem: SystemSlug.make("snes"),
  proposedGameId: null,
  proposedTags: ["source:romhack" as TagString, "quality:bad-dump" as TagString],
  discoveredAt: Iso8601.make("2026-04-18T12:00:00Z")
}

const insertEmptyTags: Omit<ImportReview, "id"> = {
  sha1: sha1B,
  sourcePath: AbsolutePath.make("/roms/mystery.bin"),
  proposedSystem: null,
  proposedGameId: null,
  proposedTags: [],
  discoveredAt: Iso8601.make("2026-04-18T12:05:00Z")
}

describe("ImportReviewRepository", () => {
  test("listUnmatched returns file context from the stored rom", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        const sql = yield* Client.SqlClient
        yield* sql`INSERT INTO roms (sha1, canonical_sha1, encoding, system, source_path, size_bytes)
          VALUES (${sha1A}, ${sha1A}, 'raw', 'snes', ${insertA.sourcePath}, 1234)`
        yield* repo.insert(insertA)
        return yield* repo.listUnmatched()
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual([{
      ...insertA,
      id: expect.any(Number),
      filename: "kaizo.sfc",
      parentFolder: "/roms/hacks",
      sizeBytes: 1234
    }])
  })

  test("proposeMatch records the agent proposal and leaves the item queued", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        const sql = yield* Client.SqlClient
        yield* sql`INSERT INTO games (id, title, system) VALUES (42, 'Proposed', 'snes')`
        yield* sql`INSERT INTO roms (sha1, canonical_sha1, encoding, system, source_path, size_bytes)
          VALUES (${sha1A}, ${sha1A}, 'raw', 'snes', ${insertA.sourcePath}, 1234)`
        yield* repo.insert(insertA)
        const proposed = yield* repo.proposeMatch(sha1A, 42 as never)
        return { proposed, queued: yield* repo.findBySha1(sha1A) }
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result.proposed).toMatchObject({ sha1: sha1A, proposedGameId: 42 })
    expect(Option.isSome(result.queued)).toBe(true)
  })
  test("insert returns the row with a positive integer id and the submitted fields", async () => {
    const row = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        return yield* repo.insert(insertA)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Number.isInteger(row.id)).toBe(true)
    expect(row.id).toBeGreaterThan(0)
    expect(row).toMatchObject(insertA)
  })

  test("insert + findBySha1 round-trips including proposedTags", async () => {
    const [inserted, found] = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        const inserted = yield* repo.insert(insertA)
        const found = yield* repo.findBySha1(sha1A)
        return [inserted, found] as const
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(found)).toBe(true)
    if (Option.isSome(found)) {
      expect(found.value).toEqual(inserted)
      expect(found.value.proposedTags).toEqual(insertA.proposedTags)
    }
  })

  test("insert + findBySourcePath returns the same row", async () => {
    const [inserted, found] = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        const inserted = yield* repo.insert(insertA)
        const found = yield* repo.findBySourcePath(insertA.sourcePath)
        return [inserted, found] as const
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(found)).toBe(true)
    if (Option.isSome(found)) {
      expect(found.value).toEqual(inserted)
    }
  })

  test("deleteBySha1 removes the row; subsequent findBySha1 is Option.none", async () => {
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        yield* repo.insert(insertA)
        yield* repo.deleteBySha1(sha1A)
        return yield* repo.findBySha1(sha1A)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(result).toEqual(Option.none())
  })

  test("proposedTags with [] round-trips to []", async () => {
    const found = await Effect.runPromise(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        yield* repo.insert(insertEmptyTags)
        return yield* repo.findBySha1(sha1B)
      }).pipe(Effect.provide(TestLayer))
    )

    expect(Option.isSome(found)).toBe(true)
    if (Option.isSome(found)) {
      expect(found.value.proposedTags).toEqual([])
    }
  })

  test("insert rejects malformed sha1 before hitting SQL", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        yield* repo.insert({ ...insertA, sha1: Sha1.make("not-a-sha1") as Sha1 })
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })

  test("insert rejects a tag without a namespace before hitting SQL", async () => {
    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const repo = yield* ImportReviewRepository
        yield* repo.insert({ ...insertA, proposedTags: ["no-colon" as TagString] })
      }).pipe(Effect.provide(TestLayer))
    )

    expect(exit._tag).toBe("Failure")
  })
})
