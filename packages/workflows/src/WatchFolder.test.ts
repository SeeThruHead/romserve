import { Effect, Fiber, Layer, Stream } from "effect"
import { describe, expect, test } from "vitest"
import { ImportFlow } from "./ImportFlow.ts"
import { AbsolutePath } from "./values.ts"
import { WatchFolder, WatchFolderFs, WatchFolderState } from "./WatchFolder.ts"

describe("WatchFolder", () => {
  test("imports a stable directory once and deduplicates its fingerprint", async () => {
    const root = AbsolutePath.make("/drop")
    const file = { path: AbsolutePath.make("/drop/game.rom"), size: 10, mtimeMs: 20 }
    const imports: Array<string> = []
    const layer = WatchFolder.layer({ stabilityCheck: 0 }).pipe(
      Layer.provide(Layer.succeed(ImportFlow, {
        importDirectory: (path) => Effect.sync(() => imports.push(path))
      })),
      Layer.provide(Layer.succeed(WatchFolderFs, {
        files: () => Effect.succeed([file]),
        watch: () => Effect.never as never
      })),
      Layer.provide(Layer.succeed(WatchFolderState, {
        load: () => Effect.succeed([]),
        save: () => Effect.void
      }))
    )
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const watcher = yield* WatchFolder
        return yield* watcher.processDirectory(root)
      }).pipe(Effect.provide(layer))
    )
    expect(result).toBe("imported")
    expect(imports).toEqual([root])
  })

  test("does not import while a snapshot is changing", async () => {
    const root = AbsolutePath.make("/drop")
    const file = { path: AbsolutePath.make("/drop/game.rom"), size: 10, mtimeMs: 20 }
    const changed = { ...file, size: 11 }
    const imports: Array<string> = []
    let scans = 0
    const layer = WatchFolder.layer({ stabilityCheck: 0 }).pipe(
      Layer.provide(
        Layer.succeed(ImportFlow, {
          importDirectory: (path) => Effect.sync(() => imports.push(path))
        })
      ),
      Layer.provide(Layer.succeed(WatchFolderFs, {
        files: () => Effect.sync(() => (++scans === 1 ? [file] : [changed])),
        watch: () => Effect.never as never
      })),
      Layer.provide(
        Layer.succeed(WatchFolderState, { load: () => Effect.succeed([]), save: () => Effect.void })
      )
    )
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        return yield* (yield* WatchFolder).processDirectory(root)
      }).pipe(Effect.provide(layer))
    )
    expect(result).toBe("unstable")
    expect(imports).toHaveLength(0)
  })

  test("persists the fingerprint only after import succeeds", async () => {
    const root = AbsolutePath.make("/drop")
    const file = { path: AbsolutePath.make("/drop/game.rom"), size: 10, mtimeMs: 20 }
    let saved: ReadonlyArray<string> = []
    const layer = WatchFolder.layer({ stabilityCheck: 0 }).pipe(
      Layer.provide(Layer.succeed(ImportFlow, { importDirectory: () => Effect.void })),
      Layer.provide(
        Layer.succeed(WatchFolderFs, {
          files: () => Effect.succeed([file]),
          watch: () => Effect.never as never
        })
      ),
      Layer.provide(Layer.succeed(WatchFolderState, {
        load: () => Effect.succeed(saved),
        save: (_, values) =>
          Effect.sync(() => {
            saved = values
          })
      }))
    )
    const result = await Effect.runPromise(
      Effect.gen(function*() {
        const watcher = yield* WatchFolder
        yield* watcher.processDirectory(root)
        return yield* watcher.processDirectory(root)
      }).pipe(Effect.provide(layer))
    )
    expect(result).toBe("skipped")
    expect(saved).toHaveLength(1)
  })

  test("runs the initial batch before waiting for filesystem events", async () => {
    const root = AbsolutePath.make("/drop")
    let imports = 0
    const file = { path: AbsolutePath.make("/drop/game.rom"), size: 1, mtimeMs: 1 }
    const layer = WatchFolder.layer({ stabilityCheck: 0, debounce: 0 }).pipe(
      Layer.provide(Layer.succeed(ImportFlow, {
        importDirectory: () =>
          Effect.sync(() => {
            imports += 1
          })
      })),
      Layer.provide(
        Layer.succeed(WatchFolderFs, {
          files: () => Effect.succeed([file]),
          watch: () => Effect.never as never
        })
      ),
      Layer.provide(
        Layer.succeed(WatchFolderState, { load: () => Effect.succeed([]), save: () => Effect.void })
      )
    )
    const fiber = Effect.runFork(
      Effect.gen(function*() {
        yield* (yield* WatchFolder).run(root)
      }).pipe(Effect.provide(layer))
    )
    await Effect.runPromise(Effect.sleep(10))
    await Effect.runPromise(Fiber.interrupt(fiber))
    expect(imports).toBe(1)
  })

  test("coalesces a watch event into another directory batch", async () => {
    const root = AbsolutePath.make("/drop")
    let imports = 0
    const file = { path: AbsolutePath.make("/drop/game.rom"), size: 1, mtimeMs: 1 }
    const layer = WatchFolder.layer({ stabilityCheck: 0, debounce: 0 }).pipe(
      Layer.provide(Layer.succeed(ImportFlow, {
        importDirectory: () =>
          Effect.sync(() => {
            imports += 1
          })
      })),
      Layer.provide(Layer.succeed(WatchFolderFs, {
        files: () => Effect.succeed([file]),
        watch: () => Stream.fromIterable([{ _tag: "changed" as const, path: file.path }])
      })),
      Layer.provide(
        Layer.succeed(WatchFolderState, { load: () => Effect.succeed([]), save: () => Effect.void })
      )
    )
    const fiber = Effect.runFork(
      Effect.gen(function*() {
        yield* (yield* WatchFolder).run(root)
      }).pipe(Effect.provide(layer))
    )
    await Effect.runPromise(Effect.sleep(20))
    await Effect.runPromise(Fiber.interrupt(fiber))
    expect(imports).toBeGreaterThan(1)
  })
})
