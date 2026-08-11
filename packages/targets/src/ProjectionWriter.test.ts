import { AbsolutePath, ByteSize, RelativePath, Sha1 } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import * as MemoryProjectionFs from "./MemoryProjectionFs.ts"
import { chunk, CHUNK_SIZE, partitionCollisions, ProjectionWriter } from "./ProjectionWriter.ts"
import type { LinkSpec } from "./schema/projection.ts"
import * as SymlinkProjection from "./SymlinkProjection.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const spec = (name: string, n: number): LinkSpec => ({
  name: RelativePath.make(name),
  sha1: sha(n),
  sizeBytes: ByteSize.make(1024)
})

describe("partitionCollisions", () => {
  test("passes through distinct names", () => {
    const { failed, unique } = partitionCollisions([spec("a.sfc", 1), spec("b.sfc", 2)])
    expect(unique).toHaveLength(2)
    expect(failed).toEqual([])
  })

  test("two blobs rendering to one name are both reported and neither is written", () => {
    const { failed, unique } = partitionCollisions([
      spec("Zelda.sfc", 1),
      spec("Zelda.sfc", 2),
      spec("Mario.sfc", 3)
    ])

    expect(unique.map((s) => s.name)).toEqual(["Mario.sfc"])
    expect(failed).toHaveLength(2)
    expect(failed.every((f) => f.reason === "name-collision")).toBe(true)
    expect(failed[0]!.detail).toContain("Zelda.sfc")
  })

  test("the same blob listed twice under one name is a harmless duplicate", () => {
    const { failed, unique } = partitionCollisions([spec("Zelda.sfc", 1), spec("Zelda.sfc", 1)])
    expect(unique).toHaveLength(1)
    expect(failed).toEqual([])
  })
})

describe("chunk", () => {
  test("returns nothing for an empty list", () => {
    expect(chunk([], CHUNK_SIZE)).toEqual([])
  })

  test("keeps a small list in one batch", () => {
    expect(chunk([1, 2, 3], CHUNK_SIZE)).toEqual([[1, 2, 3]])
  })

  test("splits a large list and preserves order and count", () => {
    const items = Array.from({ length: 12_001 }, (_, i) => i)
    const batches = chunk(items, CHUNK_SIZE)

    expect(batches).toHaveLength(3)
    expect(batches.flat()).toEqual(items)
    expect(batches.at(-1)).toHaveLength(2001)
  })
})

describe("ProjectionWriter (over an in-memory filesystem)", () => {
  const run = <A, E>(
    state: MemoryProjectionFs.MemoryFsState,
    effect: Effect.Effect<A, E, ProjectionWriter>
  ) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provide(
          SymlinkProjection.layer({ storeRoot: AbsolutePath.make("/store") }).pipe(
            Layer.provide(MemoryProjectionFs.layer(state))
          )
        )
      )
    )

  test("project creates every spec on an empty folder", async () => {
    const state = MemoryProjectionFs.emptyState()
    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.project(AbsolutePath.make("/mnt/t"), [
          spec("a.sfc", 1),
          spec("b.sfc", 2)
        ])
      })
    )

    expect(report.created).toBe(2)
    expect(report.unchanged).toBe(0)
    expect(state.get("/mnt/t")!.size).toBe(2)
  })

  test("reconcile run twice reports everything unchanged the second time", async () => {
    const state = MemoryProjectionFs.emptyState()
    const specs = [spec("a.sfc", 1), spec("b.sfc", 2)]

    const first = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), specs)
      })
    )
    const second = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), specs)
      })
    )

    expect(first.created).toBe(2)
    expect(second.created).toBe(0)
    expect(second.unchanged).toBe(2)
    expect(second.removed).toBe(0)
  })

  test("reconcile removes entries no longer desired", async () => {
    const state = MemoryProjectionFs.emptyState()

    await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), [
          spec("a.sfc", 1),
          spec("b.sfc", 2)
        ])
      })
    )
    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), [spec("a.sfc", 1)])
      })
    )

    expect(report.removed).toBe(1)
    expect([...state.get("/mnt/t")!.keys()]).toEqual(["a.sfc"])
  })

  test("project leaves undesired entries alone; only reconcile prunes", async () => {
    const state = MemoryProjectionFs.emptyState()

    await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.project(AbsolutePath.make("/mnt/t"), [
          spec("a.sfc", 1),
          spec("b.sfc", 2)
        ])
      })
    )
    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.project(AbsolutePath.make("/mnt/t"), [spec("a.sfc", 1)])
      })
    )

    expect(report.removed).toBe(0)
    expect(state.get("/mnt/t")!.size).toBe(2)
  })

  test("a rename relinks one entry and drops the old name", async () => {
    const state = MemoryProjectionFs.emptyState()

    await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), [spec("Old Name.sfc", 1)])
      })
    )
    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), [spec("New Name.sfc", 1)])
      })
    )

    expect(report.created).toBe(1)
    expect(report.removed).toBe(1)
    expect([...state.get("/mnt/t")!.keys()]).toEqual(["New Name.sfc"])
  })

  test("a collision is reported as data and does not abort the rest of the batch", async () => {
    const state = MemoryProjectionFs.emptyState()
    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), [
          spec("dupe.sfc", 1),
          spec("dupe.sfc", 2),
          spec("fine.sfc", 3)
        ])
      })
    )

    expect(report.failed).toHaveLength(2)
    expect(report.created).toBe(1)
    expect([...state.get("/mnt/t")!.keys()]).toEqual(["fine.sfc"])
  })

  test("a large batch spanning several chunks writes every entry", async () => {
    const state = MemoryProjectionFs.emptyState()
    const specs = Array.from({ length: 12_001 }, (_, i) => spec(`game-${i}.sfc`, i))

    const report = await run(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(AbsolutePath.make("/mnt/t"), specs)
      })
    )

    expect(report.created).toBe(12_001)
    expect(state.get("/mnt/t")!.size).toBe(12_001)
  })
})
