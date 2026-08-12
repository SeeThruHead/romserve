import { AbsolutePath, ByteSize, RelativePath, Sha1 } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import * as MemoryProjectionFs from "./MemoryProjectionFs.ts"
import { ProjectionWriter } from "./ProjectionWriter.ts"
import type { LinkSpec } from "./schema/projection.ts"
import * as SymlinkProjection from "./SymlinkProjection.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const spec = (name: string, n: number): LinkSpec => ({
  name: RelativePath.make(name),
  sha1: sha(n),
  sizeBytes: ByteSize.make(1024)
})

const runInMemory = <A, E>(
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

// ---------------------------------------------------------------------------
// The same writer, driven against an in-memory ProjectionFs — no disk involved.
// ---------------------------------------------------------------------------

describe("SymlinkProjection without a filesystem", () => {
  const root = AbsolutePath.make("/mnt/target")

  test("creates a link per spec", async () => {
    const state = MemoryProjectionFs.emptyState()
    const report = await runInMemory(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(root, [spec("a.sfc", 1), spec("b.sfc", 2)])
      })
    )

    expect(report.created).toBe(2)
    expect(report.failed).toEqual([])
  })

  test("a second reconcile changes nothing", async () => {
    const state = MemoryProjectionFs.emptyState()
    const specs = [spec("a.sfc", 1), spec("b.sfc", 2)]
    const once = Effect.gen(function*() {
      const writer = yield* ProjectionWriter
      return yield* writer.reconcile(root, specs)
    })

    await runInMemory(state, once)
    const second = await runInMemory(state, once)

    expect(second.created).toBe(0)
    expect(second.unchanged).toBe(2)
  })

  test("removing a spec prunes it", async () => {
    const state = MemoryProjectionFs.emptyState()
    await runInMemory(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(root, [spec("a.sfc", 1), spec("b.sfc", 2)])
      })
    )
    const report = await runInMemory(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(root, [spec("a.sfc", 1)])
      })
    )

    expect(report.removed).toBe(1)
  })

  test("a regular file occupying the name is reported, never overwritten", async () => {
    const state = MemoryProjectionFs.emptyState()
    MemoryProjectionFs.putForeign(state, root, RelativePath.make("Precious.sfc"))

    const report = await runInMemory(
      state,
      Effect.gen(function*() {
        const writer = yield* ProjectionWriter
        return yield* writer.reconcile(root, [spec("Precious.sfc", 1)])
      })
    )

    expect(report.created).toBe(0)
    expect(report.failed[0]!.reason).toBe("occupied-by-real-file")
  })
})
