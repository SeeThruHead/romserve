import * as NodeChildProcessSpawner from "@effect/platform-node-shared/NodeChildProcessSpawner"
import * as NodeFileSystem from "@effect/platform-node-shared/NodeFileSystem"
import * as NodePath from "@effect/platform-node-shared/NodePath"
import { AbsolutePath, ByteSize, RelativePath, Sha1 } from "@romserve/kernel"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as NodeProjectionFs from "./NodeProjectionFs.ts"
import { ProjectionWriter } from "./ProjectionWriter.ts"
import * as RsyncBinary from "./RsyncBinary.ts"
import * as RsyncProjection from "./RsyncProjection.ts"
import type { LinkSpec } from "./schema/projection.ts"

const rsync = RsyncBinary.layer.pipe(
  Layer.provide(
    NodeChildProcessSpawner.layer.pipe(
      Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))
    )
  )
)

let root = ""
let storeRoot = AbsolutePath.make("/")
let stagingRoot = AbsolutePath.make("/")
let target = AbsolutePath.make("/")

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const spec = (name: string, n: number): LinkSpec => ({
  name: RelativePath.make(name),
  sha1: sha(n),
  sizeBytes: ByteSize.make(4)
})

const seedBlob = (n: number): void => {
  const hash = sha(n)
  const folder = path.join(storeRoot, hash.slice(0, 2))
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, hash), `rom${n}`)
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-rsync-projection-"))
  storeRoot = AbsolutePath.make(path.join(root, "store"))
  stagingRoot = AbsolutePath.make(path.join(root, "staging"))
  target = AbsolutePath.make(path.join(root, "card"))
  fs.mkdirSync(storeRoot, { recursive: true })
})

afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const writer = () =>
  RsyncProjection.layer({ storeRoot, stagingRoot }).pipe(
    Layer.provide(Layer.mergeAll(NodeProjectionFs.layer, rsync))
  )

const reconcile = (specs: ReadonlyArray<LinkSpec>, into: AbsolutePath = target) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const projection = yield* ProjectionWriter
      return yield* projection.reconcile(into, specs)
    }).pipe(Effect.provide(writer()))
  )

const contents = (name: string): string => fs.readFileSync(path.join(target, name), "utf8")

describe("RsyncProjection", () => {
  test("writes real files under the projected names", async () => {
    seedBlob(1)
    seedBlob(2)

    const report = await reconcile([spec("snes/Chrono Trigger.sfc", 1), spec("gb/Tetris.gb", 2)])

    expect(report.created).toBe(2)
    expect(report.failed).toEqual([])
    expect(contents("snes/Chrono Trigger.sfc")).toBe("rom1")
    expect(fs.lstatSync(path.join(target, "gb/Tetris.gb")).isSymbolicLink()).toBe(false)
  })

  // FAT32 stores mtimes to 2 seconds. Without --modify-window rsync sees every
  // file as changed and re-copies the whole card, so the mtime is coarsened
  // deliberately here rather than trusted to be already coarse.
  test("a second run copies nothing, at FAT32 mtime granularity", async () => {
    seedBlob(1)
    const specs = [spec("Tetris.gb", 1)]
    await reconcile(specs)

    const file = path.join(target, "Tetris.gb")
    const shifted = new Date(fs.statSync(file).mtime.getTime() + 1500)
    fs.utimesSync(file, shifted, shifted)

    const second = await reconcile(specs)

    expect(second.created).toBe(0)
    expect(second.unchanged).toBe(1)
  })

  test("dropping a game removes the file from the target", async () => {
    seedBlob(1)
    seedBlob(2)
    await reconcile([spec("Tetris.gb", 1), spec("Zelda.gb", 2)])

    const report = await reconcile([spec("Tetris.gb", 1)])

    expect(report.removed).toBeGreaterThan(0)
    expect(fs.existsSync(path.join(target, "Zelda.gb"))).toBe(false)
    expect(fs.existsSync(path.join(target, "Tetris.gb"))).toBe(true)
  })

  test("a folder we did not write is refused, not emptied", async () => {
    seedBlob(1)
    const theirs = AbsolutePath.make(path.join(root, "someones-photos"))
    fs.mkdirSync(theirs, { recursive: true })
    fs.writeFileSync(path.join(theirs, "holiday.jpg"), "precious")

    const failure = await Effect.runPromise(
      Effect.gen(function*() {
        const projection = yield* ProjectionWriter
        return yield* projection.reconcile(theirs, [spec("Tetris.gb", 1)])
      }).pipe(Effect.provide(writer()), Effect.flip)
    )

    expect(failure.reason).toBe("not-a-projection")
    expect(fs.readFileSync(path.join(theirs, "holiday.jpg"), "utf8")).toBe("precious")
  })

  test("the marker it leaves behind makes the next run acceptable", async () => {
    seedBlob(1)
    await reconcile([spec("Tetris.gb", 1)])

    expect(fs.existsSync(path.join(target, RsyncProjection.MARKER))).toBe(true)

    const second = await reconcile([spec("Tetris.gb", 1)])
    expect(second.failed).toEqual([])
  })

  test("a blob missing from the store leaves a dangling link, not a file", async () => {
    const failure = await Effect.runPromise(
      Effect.gen(function*() {
        const projection = yield* ProjectionWriter
        return yield* projection.reconcile(target, [spec("Missing.gb", 9)])
      }).pipe(Effect.provide(writer()), Effect.flip)
    )

    // rsync -L cannot dereference a link with nothing behind it: exit 23.
    expect(failure.reason).toBe("unwritable")
    expect(failure.detail).toContain("partial-transfer")
  })
})
