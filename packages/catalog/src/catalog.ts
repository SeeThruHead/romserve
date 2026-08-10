import { type DatFile, DatIndex, type DatMatch, parseAnyDat } from "@romserve/core"
import { Context, Data, Effect, Layer, Option } from "effect"
import { readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export class DatCatalogError extends Data.TaggedError("DatCatalogError")<{
  readonly reason: string
  readonly cause?: unknown
}> {}

export class DatCatalog extends Context.Service<DatCatalog, {
  readonly lookupBySha1: (sha1: string) => Option.Option<DatMatch>
  readonly lookupByCrc32: (crc32: string) => Option.Option<DatMatch>
  readonly lookupByMd5: (md5: string) => Option.Option<DatMatch>
  readonly systems: ReadonlyArray<string>
  readonly size: number
}>()("DatCatalog") {}

const isDatFile = (name: string): boolean => {
  const lower = name.toLowerCase()
  return lower.endsWith(".dat") || lower.endsWith(".xml")
}

const walk = async (root: string): Promise<Array<string>> => {
  const entries = await readdir(root, { withFileTypes: true })
  const out: Array<string> = []
  for (const ent of entries) {
    const full = join(root, ent.name)
    if (ent.isDirectory()) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- sequential by design: parallel recursion exhausts file descriptors on large libraries
      out.push(...(await walk(full)))
    } else if (ent.isFile() && isDatFile(ent.name)) {
      out.push(full)
    }
  }
  return out
}

const loadIndex = (root: string): Effect.Effect<DatIndex, DatCatalogError> =>
  Effect.tryPromise({
    try: async () => {
      const paths = await walk(root)
      const dats: Array<DatFile> = []
      for (const path of paths) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- sequential by design: parallel recursion exhausts file descriptors on large libraries
        const text = await readFile(path, "utf-8")
        try {
          dats.push(parseAnyDat(text))
        } catch (cause) {
          throw new Error(
            `Failed to parse ${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
            { cause: cause }
          )
        }
      }
      return DatIndex.fromMany(dats)
    },
    catch: (cause) =>
      new DatCatalogError({
        reason: `Failed to load DAT catalog from ${root}`,
        cause
      })
  })

export const DatCatalogLive = (
  root: string
): Layer.Layer<DatCatalog, DatCatalogError> =>
  Layer.effect(
    DatCatalog,
    loadIndex(root).pipe(
      Effect.map((index) =>
        DatCatalog.of({
          lookupBySha1: (sha1) => Option.fromNullishOr(index.lookupBySha1(sha1)),
          lookupByCrc32: (crc) => Option.fromNullishOr(index.lookupByCrc32(crc)),
          lookupByMd5: (md5) => Option.fromNullishOr(index.lookupByMd5(md5)),
          systems: index.systems,
          size: index.size
        })
      )
    )
  )

export const packagedDatsDir = (): string => resolve(fileURLToPath(import.meta.url), "../../dats")
