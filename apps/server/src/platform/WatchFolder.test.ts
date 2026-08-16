import { AbsolutePath } from "@romserve/store"
import { type WatchedFile, WatchFolderFs, WatchFolderState } from "@romserve/workflows"
import { Effect } from "effect"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, test } from "vitest"
import { layer } from "./WatchFolder.ts"

describe("server watch-folder platform", () => {
  test("scans nested files with size and modification metadata", async () => {
    const root = AbsolutePath.make(await mkdtemp(join(tmpdir(), "romserve-watch-")))
    await writeFile(join(root, "game.rom"), "rom")
    const nested = join(root, "nested")
    await mkdir(nested)
    await writeFile(join(nested, "disc.iso"), "disc")
    const files = await Effect.runPromise(
      Effect.gen(function*() {
        return yield* (yield* WatchFolderFs).files(root)
      }).pipe(Effect.provide(layer({ statePath: AbsolutePath.make(join(root, "state.json")) })))
    )
    expect(files.map((file) => file.path)).toEqual([
      join(root, "game.rom"),
      join(nested, "disc.iso")
    ])
    expect(files.every((file: WatchedFile) => file.size > 0 && file.mtimeMs > 0)).toBe(true)
  })

  test("persists fingerprints atomically and reloads them", async () => {
    const root = AbsolutePath.make(await mkdtemp(join(tmpdir(), "romserve-watch-")))
    const statePath = AbsolutePath.make(join(root, "state.json"))
    const values = ["/watch/game.rom:3:4"]
    const state = layer({ statePath })
    await Effect.runPromise(
      Effect.gen(function*() {
        yield* (yield* WatchFolderState).save(root, values)
      }).pipe(Effect.provide(state))
    )
    await expect(readFile(statePath, "utf8")).resolves.toContain(values[0])
    await expect(
      Effect.runPromise(
        Effect.gen(function*() {
          return yield* (yield* WatchFolderState).load(root)
        }).pipe(Effect.provide(state))
      )
    ).resolves.toEqual(values)
  })
})
