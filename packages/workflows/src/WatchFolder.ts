import { Context, Effect, Layer, Stream } from "effect"
import { ImportFlow, type ImportFlowError } from "./ImportFlow.ts"
import type { AbsolutePath } from "./values.ts"
export type WatchedFile = {
  readonly path: AbsolutePath
  readonly size: number
  readonly mtimeMs: number
}
export type WatchFolderEvent = { readonly _tag: "changed"; readonly path: AbsolutePath } | {
  readonly _tag: "directory-unavailable"
}
export class WatchFolderFs extends Context.Service<
  WatchFolderFs,
  {
    readonly files: (root: AbsolutePath) => Effect.Effect<ReadonlyArray<WatchedFile>>
    readonly watch: (root: AbsolutePath) => Stream.Stream<WatchFolderEvent>
  }
>()("WatchFolderFs") {}
export class WatchFolderState extends Context.Service<
  WatchFolderState,
  {
    readonly load: (root: AbsolutePath) => Effect.Effect<ReadonlyArray<string>>
    readonly save: (root: AbsolutePath, values: ReadonlyArray<string>) => Effect.Effect<void>
  }
>()("WatchFolderState") {}
export type WatchFolderResult = "imported" | "skipped" | "unstable"
export class WatchFolder extends Context.Service<
  WatchFolder,
  {
    readonly processDirectory: (
      root: AbsolutePath
    ) => Effect.Effect<WatchFolderResult, ImportFlowError>
    readonly run: (root: AbsolutePath) => Effect.Effect<void, ImportFlowError>
  }
>()("WatchFolder") {
  static layer(
    config: { readonly stabilityCheck?: number; readonly debounce?: number } = {}
  ): Layer.Layer<WatchFolder, never, ImportFlow | WatchFolderFs | WatchFolderState> {
    return Layer.effect(WatchFolder)(Effect.gen(function*() {
      const flow = yield* ImportFlow
      const fs = yield* WatchFolderFs
      const state = yield* WatchFolderState
      const processDirectory = (root: AbsolutePath) =>
        Effect.gen(function*() {
          const before = yield* fs.files(root)
          yield* Effect.sleep(config.stabilityCheck ?? 1_000)
          const after = yield* fs.files(root)
          const same = before.length === after.length && before.every((f) =>
            after.some((g) =>
              `${f.path}:${f.size}:${f.mtimeMs}` === `${g.path}:${g.size}:${g.mtimeMs}`
            )
          )
          if (!same) return "unstable" as const
          const values = after.map((f) => `${f.path}:${f.size}:${f.mtimeMs}`)
          const seen = new Set(yield* state.load(root))
          if (values.every((value) => seen.has(value))) return "skipped" as const
          yield* flow.importDirectory(root)
          yield* state.save(root, values)
          return "imported" as const
        })
      const run = (root: AbsolutePath) =>
        Effect.gen(function*() {
          yield* processDirectory(root)
          yield* Effect.forever(Effect.suspend(() =>
            fs.watch(root).pipe(
              Stream.debounce(config.debounce ?? 1_000),
              Stream.runForEach(() => processDirectory(root))
            )
          ))
        })
      return { processDirectory, run }
    }))
  }
}
