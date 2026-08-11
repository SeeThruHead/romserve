import { AbsolutePath, ByteSize, RelativePath, Sha1 } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as MemoryProjectionFs from "./MemoryProjectionFs.ts"
import * as NodeProjectionFs from "./NodeProjectionFs.ts"
import { ProjectionWriter } from "./ProjectionWriter.ts"
import type { LinkSpec } from "./schema/projection.ts"
import * as SymlinkProjection from "./SymlinkProjection.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const spec = (name: string, n: number): LinkSpec => ({
  name: RelativePath.make(name),
  sha1: sha(n),
  sizeBytes: ByteSize.make(1024)
})

let root = ""
let storeRoot = ""
let target = ""

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-symlink-"))
  storeRoot = path.join(root, "store")
  target = path.join(root, "target")
  fs.mkdirSync(storeRoot, { recursive: true })
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const seedBlob = (n: number): void => {
  const dir = path.join(storeRoot, sha(n).slice(0, 2))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, sha(n)), `blob ${n}`)
}

const run = <A, E>(effect: Effect.Effect<A, E, ProjectionWriter>) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(
        SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
          Layer.provide(NodeProjectionFs.layer)
        )
      )
    )
  )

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

const reconcile = (specs: ReadonlyArray<LinkSpec>) =>
  run(Effect.gen(function*() {
    const writer = yield* ProjectionWriter
    return yield* writer.reconcile(AbsolutePath.make(target), specs)
  }))

const entries = (): ReadonlyArray<string> =>
  fs.existsSync(target) ? fs.readdirSync(target).toSorted() : []

describe("SymlinkProjection", () => {
  test("creates a link per spec pointing at the sharded blob", async () => {
    seedBlob(1)
    const report = await reconcile([spec("Zelda.sfc", 1)])

    expect(report.created).toBe(1)
    const link = path.join(target, "Zelda.sfc")
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true)
    expect(fs.readlinkSync(link)).toBe(path.join(storeRoot, "00", sha(1)))
    expect(fs.readFileSync(link, "utf8")).toBe("blob 1")
  })

  test("a second reconcile reports everything unchanged and writes nothing", async () => {
    seedBlob(1)
    seedBlob(2)
    const specs = [spec("a.sfc", 1), spec("b.sfc", 2)]

    await reconcile(specs)
    const before = fs.lstatSync(path.join(target, "a.sfc")).mtimeMs
    const report = await reconcile(specs)

    expect(report.created).toBe(0)
    expect(report.unchanged).toBe(2)
    expect(fs.lstatSync(path.join(target, "a.sfc")).mtimeMs).toBe(before)
  })

  test("removing a game from desired unlinks exactly that entry", async () => {
    seedBlob(1)
    seedBlob(2)
    await reconcile([spec("a.sfc", 1), spec("b.sfc", 2)])
    const report = await reconcile([spec("a.sfc", 1)])

    expect(report.removed).toBe(1)
    expect(entries()).toEqual(["a.sfc"])
  })

  test("a rename relinks under the new name and leaves the blob untouched", async () => {
    seedBlob(1)
    await reconcile([spec("Old.sfc", 1)])
    const report = await reconcile([spec("New.sfc", 1)])

    expect(report.created).toBe(1)
    expect(report.removed).toBe(1)
    expect(entries()).toEqual(["New.sfc"])
    expect(fs.readFileSync(path.join(storeRoot, "00", sha(1)), "utf8")).toBe("blob 1")
  })

  test("nested layout paths are created", async () => {
    seedBlob(1)
    await reconcile([spec("snes/Zelda.sfc", 1)])

    const link = path.join(target, "snes", "Zelda.sfc")
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true)
  })

  test("a regular file where a link is expected is reported, never overwritten", async () => {
    seedBlob(1)
    fs.mkdirSync(target, { recursive: true })
    fs.writeFileSync(path.join(target, "Precious.sfc"), "user data")

    const report = await reconcile([spec("Precious.sfc", 1)])

    expect(report.created).toBe(0)
    expect(report.failed).toHaveLength(1)
    expect(report.failed[0]!.reason).toBe("occupied-by-real-file")
    expect(fs.readFileSync(path.join(target, "Precious.sfc"), "utf8")).toBe("user data")
  })

  test("a collision writes neither side and reports both", async () => {
    seedBlob(1)
    seedBlob(2)
    seedBlob(3)

    const report = await reconcile([
      spec("dupe.sfc", 1),
      spec("dupe.sfc", 2),
      spec("fine.sfc", 3)
    ])

    expect(report.failed).toHaveLength(2)
    expect(entries()).toEqual(["fine.sfc"])
  })

  test("a dangling blob still links — absence is visible, not silently dropped", async () => {
    const report = await reconcile([spec("Missing.sfc", 9)])

    expect(report.created).toBe(1)
    expect(fs.lstatSync(path.join(target, "Missing.sfc")).isSymbolicLink()).toBe(true)
    expect(fs.existsSync(path.join(target, "Missing.sfc"))).toBe(false)
  })

  test("projects a few thousand links and reconciles them incrementally", async () => {
    const count = 3000
    const specs = Array.from({ length: count }, (_, i) => spec(`game-${i}.sfc`, i))

    const first = await reconcile(specs)
    expect(first.created).toBe(count)

    const second = await reconcile([...specs, spec(`game-${count}.sfc`, count)])
    expect(second.created).toBe(1)
    expect(second.unchanged).toBe(count)
    expect(second.removed).toBe(0)
  })

  test.skipIf(process.env["ROMSERVE_PERF"] === undefined)(
    "sustains a workable link rate at scale",
    async () => {
      const count = 200_000
      const specs = Array.from({ length: count }, (_, i) => spec(`game-${i}.sfc`, i))

      const started = performance.now()
      const report = await reconcile(specs)
      const perSecond = count / ((performance.now() - started) / 1000)

      expect(report.created).toBe(count)
      expect(perSecond).toBeGreaterThan(10_000)
    },
    120_000
  )
})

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
