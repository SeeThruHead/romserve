import { DatSource, DatSourceError } from "@romserve/catalog"
import { Effect, Layer } from "effect"
import { readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The shell's answer to the catalog's question. DATs are files in a directory
 * here; the catalog neither knows nor cares.
 */
const CONCURRENCY = 8

const isDat = (name: string): boolean => /\.(dat|xml)$/i.test(name)

const walk = async (root: string): Promise<ReadonlyArray<string>> => {
  const entries = await readdir(root, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const full = join(root, entry.name)
      if (entry.isDirectory()) return walk(full)
      return entry.isFile() && isDat(entry.name) ? [full] : []
    })
  )
  return nested.flat()
}

/** The DATs shipped inside the catalog package. */
export const packagedDatsDir = (): string =>
  resolve(fileURLToPath(import.meta.url), "../../../../../packages/catalog/dats")

export const layer = (root: string): Layer.Layer<DatSource> =>
  Layer.succeed(DatSource)({
    all: Effect.tryPromise({
      try: async () => {
        const paths = await walk(root)
        const batches = Array.from(
          { length: Math.ceil(paths.length / CONCURRENCY) },
          (_, batch) => paths.slice(batch * CONCURRENCY, (batch + 1) * CONCURRENCY)
        )
        const read = await batches.reduce<Promise<Array<string>>>(
          async (sofar, batch) => [
            ...(await sofar),
            ...(await Promise.all(batch.map((path) => readFile(path, "utf8"))))
          ],
          Promise.resolve([])
        )
        return read
      },
      catch: (cause) =>
        new DatSourceError({
          detail: cause instanceof Error ? cause.message : String(cause)
        })
    })
  })
