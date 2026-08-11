import * as NodeChildProcessSpawner from "@effect/platform-node-shared/NodeChildProcessSpawner"
import * as NodeFileSystem from "@effect/platform-node-shared/NodeFileSystem"
import * as NodePath from "@effect/platform-node-shared/NodePath"
import { AbsolutePath, RelativePath } from "@romserve/kernel"
import { Duration, Effect, Layer, PlatformError } from "effect"
import { ChildProcessSpawner } from "effect/unstable/process"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import type { RsyncOptions } from "./Rsync.ts"
import { Rsync, RsyncFailure } from "./Rsync.ts"
import * as RsyncBinary from "./RsyncBinary.ts"

// vitest runs on Node, so the Node spawner is the real one here. Bun's is a
// re-export of it; the shell picks whichever its runtime provides.
const spawner = NodeChildProcessSpawner.layer.pipe(
  Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))
)

const rsync = RsyncBinary.layer.pipe(Layer.provide(spawner))

let root = ""
let source = AbsolutePath.make("/")
let destination = AbsolutePath.make("/")

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-rsync-"))
  source = AbsolutePath.make(path.join(root, "source"))
  destination = AbsolutePath.make(path.join(root, "destination"))
  fs.mkdirSync(source, { recursive: true })
  fs.mkdirSync(destination, { recursive: true })
})

afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

const defaults = {
  deleteExtraneous: false,
  followSymlinks: false,
  modifyWindow: Duration.seconds(2),
  dryRun: false,
  exclude: []
} as const

const run = (overrides: Partial<RsyncOptions> = {}) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const service = yield* Rsync
      return yield* service.run({ source, destination, ...defaults, ...overrides })
    }).pipe(Effect.provide(rsync))
  )

const write = (folder: string, name: string, contents: string): void => {
  fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true })
  fs.writeFileSync(path.join(folder, name), contents)
}

const exists = (name: string): boolean => fs.existsSync(path.join(destination, name))

describe("Rsync", () => {
  test("copies the contents of the source into the destination", async () => {
    write(source, "snes/Chrono Trigger.sfc", "rom")
    write(source, "gb/Tetris.gb", "rom")

    const report = await run()

    // rsync counts directories it creates, so two files plus snes/ and gb/.
    expect(report.created).toBe(4)
    expect(report.transferred).toBe(2)
    expect(report.deleted).toBe(0)
    expect(report.bytesSent).toBeGreaterThan(0)
    expect(exists("snes/Chrono Trigger.sfc")).toBe(true)
    expect(exists("gb/Tetris.gb")).toBe(true)
  })

  // Both directories are named, never their contents. Passing `source` without
  // a trailing slash to rsync would nest the tree one level deeper.
  test("copies contents, not the source folder itself", async () => {
    write(source, "Tetris.gb", "rom")

    await run()

    expect(exists("Tetris.gb")).toBe(true)
    expect(exists("source")).toBe(false)
  })

  test("a second run transfers nothing", async () => {
    write(source, "Tetris.gb", "rom")
    await run()

    const second = await run()

    expect(second.transferred).toBe(0)
    expect(second.created).toBe(0)
  })

  test("--delete removes what the source no longer has", async () => {
    write(source, "Keep.gb", "rom")
    write(destination, "Gone.gb", "stale")

    const report = await run({ deleteExtraneous: true })

    expect(report.deleted).toBe(1)
    expect(exists("Gone.gb")).toBe(false)
    expect(exists("Keep.gb")).toBe(true)
  })

  test("without --delete an extraneous file survives", async () => {
    write(source, "Keep.gb", "rom")
    write(destination, "Mine.txt", "hand written")

    const report = await run()

    expect(report.deleted).toBe(0)
    expect(exists("Mine.txt")).toBe(true)
  })

  test("--dry-run reports what it would do and writes nothing", async () => {
    write(source, "Tetris.gb", "rom")
    write(destination, "Gone.gb", "stale")

    const report = await run({ deleteExtraneous: true, dryRun: true })

    expect(report.transferred).toBe(1)
    expect(report.deleted).toBe(1)
    expect(exists("Tetris.gb")).toBe(false)
    expect(exists("Gone.gb")).toBe(true)
  })

  // The staging tree is symlinks into the CAS; the card needs the bytes.
  test("followSymlinks copies what a link points at", async () => {
    write(root, "blob", "rom")
    fs.symlinkSync(path.join(root, "blob"), path.join(source, "Tetris.gb"))

    await run({ followSymlinks: true })

    expect(fs.lstatSync(path.join(destination, "Tetris.gb")).isSymbolicLink()).toBe(false)
    expect(fs.readFileSync(path.join(destination, "Tetris.gb"), "utf8")).toBe("rom")
  })

  test("an excluded name is neither copied nor deleted", async () => {
    write(source, "Tetris.gb", "rom")
    write(destination, ".romserve-projection", "")

    const report = await run({
      deleteExtraneous: true,
      exclude: [RelativePath.make(".romserve-projection")]
    })

    expect(report.deleted).toBe(0)
    expect(exists(".romserve-projection")).toBe(true)
  })

  test("a missing source directory fails with the exit code and stderr", async () => {
    const failure = await Effect.runPromise(
      Effect.gen(function*() {
        const service = yield* Rsync
        return yield* service.run({
          source: AbsolutePath.make(path.join(root, "absent")),
          destination,
          ...defaults
        })
      }).pipe(Effect.provide(rsync), Effect.flip)
    )

    expect(failure).toBeInstanceOf(RsyncFailure)
    expect(failure.exitCode).not.toBe(0)
    expect(failure.stderr).toContain("No such file or directory")
  })

  // The binary being absent arrives as a spawn failure, never an exit code, so
  // it is reproduced by a spawner that cannot find it rather than by a PATH.
  test("a missing rsync binary is a typed error, not a crash", async () => {
    const absent = Layer.succeed(ChildProcessSpawner.ChildProcessSpawner)(
      ChildProcessSpawner.make(() =>
        Effect.fail(
          new PlatformError.PlatformError(
            new PlatformError.SystemError({
              _tag: "NotFound",
              module: "ChildProcess",
              method: "spawn",
              description: `Executable not found in $PATH: "rsync"`
            })
          )
        )
      )
    )

    const failure = await Effect.runPromise(
      Effect.gen(function*() {
        const service = yield* Rsync
        return yield* service.run({ source, destination, ...defaults })
      }).pipe(Effect.provide(RsyncBinary.layer.pipe(Layer.provide(absent))), Effect.flip)
    )

    expect(failure.reason).toBe("not-installed")
    expect(failure.exitCode).toBe(null)
  })
})
