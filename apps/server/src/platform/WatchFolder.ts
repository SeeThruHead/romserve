import type { AbsolutePath } from "@romserve/store"
import { type WatchedFile, WatchFolderFs, WatchFolderState } from "@romserve/workflows"
import { Effect, Layer, Stream } from "effect"
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

const walk = async (root: AbsolutePath): Promise<ReadonlyArray<WatchedFile>> => {
  const entries = await readdir(root, { withFileTypes: true })
  const files = await Promise.all(entries.map(async (entry) => {
    const path = join(root, entry.name) as AbsolutePath
    if (entry.isDirectory()) return walk(path)
    if (!entry.isFile()) return []
    const details = await stat(path)
    return [{ path, size: details.size, mtimeMs: details.mtimeMs }]
  }))
  return files.flat()
}

const scan = (root: AbsolutePath): Effect.Effect<ReadonlyArray<WatchedFile>> =>
  Effect.promise(() =>
    walk(root).then((files) => files.toSorted((a, b) => a.path.localeCompare(b.path))).catch(
      () => []
    )
  )

const fingerprint = (files: ReadonlyArray<WatchedFile>): string =>
  files.map((file) => `${file.path}:${file.size}:${file.mtimeMs}`).join("\n")

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

export const layer = (config: {
  readonly pollIntervalMs?: number
  readonly statePath: AbsolutePath
}): Layer.Layer<WatchFolderFs | WatchFolderState> =>
  Layer.mergeAll(
    Layer.succeed(WatchFolderFs)({
      files: scan,
      watch: (root) =>
        Stream.fromAsyncIterable(
          (async function*() {
            let previous = fingerprint(await Effect.runPromise(scan(root)))
            while (true) {
              // Polls must stay sequential so a slow network share cannot overlap scans.
              // oxlint-disable-next-line no-await-in-loop
              await wait(config.pollIntervalMs ?? 250)
              // oxlint-disable-next-line no-await-in-loop
              const next = fingerprint(await Effect.runPromise(scan(root)))
              if (next !== previous) {
                previous = next
                yield { _tag: "changed" as const, path: root }
              }
            }
          })(),
          () => new Error("watch folder polling failed")
        ).pipe(Stream.orDie)
    }),
    Layer.succeed(WatchFolderState)({
      load: (root) =>
        Effect.promise(async () => {
          try {
            const contents = JSON.parse(await readFile(config.statePath, "utf8")) as Record<
              string,
              unknown
            >
            const values = contents[root]
            return Array.isArray(values) &&
                values.every((value): value is string => typeof value === "string")
              ? values
              : []
          } catch {
            return []
          }
        }),
      save: (root, values) =>
        Effect.promise(async () => {
          await mkdir(dirname(config.statePath), { recursive: true })
          let contents: Record<string, unknown> = {}
          try {
            contents = JSON.parse(await readFile(config.statePath, "utf8")) as Record<
              string,
              unknown
            >
          } catch {
            // A missing or incomplete state file can safely be rebuilt.
          }
          contents[root] = values
          const temporary = `${config.statePath}.tmp`
          await writeFile(temporary, JSON.stringify(contents))
          await rename(temporary, config.statePath)
        })
    })
  )
