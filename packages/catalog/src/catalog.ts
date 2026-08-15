import { type DatFile, DatIndex, type DatMatch, type DatName, parseAnyDat } from "@romserve/catalog"
import { AbsolutePath } from "@romserve/kernel"
import type { Crc32, Md5, Sha1 } from "@romserve/kernel"
import { Context, Data, Effect, Layer, Option } from "effect"
import { readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import type { Digests } from "./schema/primitives.ts"

export class DatCatalogError extends Data.TaggedError("DatCatalogError")<{
  readonly reason: string
  readonly cause?: unknown
}> {}

export class DatCatalog extends Context.Service<DatCatalog, {
  readonly identify: (hashes: Digests) => Option.Option<DatMatch>
  readonly lookupBySha1: (sha1: Sha1) => Option.Option<DatMatch>
  readonly lookupByCrc32: (crc32: Crc32) => Option.Option<DatMatch>
  readonly lookupByMd5: (md5: Md5) => Option.Option<DatMatch>
  readonly systems: ReadonlyArray<DatName>
  readonly size: number
}>()("DatCatalog") {}

const isDatFile = (name: string): boolean => {
  const lower = name.toLowerCase()
  return lower.endsWith(".dat") || lower.endsWith(".xml")
}

const WALK_CONCURRENCY = 8

const walk = (root: AbsolutePath): Effect.Effect<ReadonlyArray<AbsolutePath>, unknown> =>
  Effect.tryPromise(() => readdir(root, { withFileTypes: true })).pipe(
    Effect.flatMap((entries) =>
      Effect.forEach(
        entries,
        (entry) => {
          const full = AbsolutePath.make(join(root, entry.name))
          if (entry.isDirectory()) return walk(full)
          return Effect.succeed(entry.isFile() && isDatFile(entry.name) ? [full] : [])
        },
        { concurrency: WALK_CONCURRENCY }
      )
    ),
    Effect.map((nested) => nested.flat())
  )

const readDat = (path: AbsolutePath): Effect.Effect<DatFile, unknown> =>
  Effect.tryPromise(() => readFile(path, "utf-8")).pipe(
    Effect.flatMap((text) =>
      Effect.try({
        try: () => parseAnyDat(text),
        catch: (cause) =>
          new Error(
            `Failed to parse ${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
            { cause }
          )
      })
    )
  )

const loadIndex = (root: AbsolutePath): Effect.Effect<DatIndex, DatCatalogError> =>
  walk(root).pipe(
    Effect.flatMap((paths) => Effect.forEach(paths, readDat, { concurrency: WALK_CONCURRENCY })),
    Effect.map((dats) => DatIndex.fromMany(dats)),
    Effect.mapError((cause) =>
      new DatCatalogError({
        reason: `Failed to load DAT catalog from ${root}`,
        cause
      })
    ),
    Effect.tap((index) => Effect.annotateCurrentSpan("dat.systems", index.systems.length)),
    Effect.withSpan("catalog/DatCatalog.loadIndex")
  )

export const DatCatalogLive = (
  root: AbsolutePath
): Layer.Layer<DatCatalog, DatCatalogError> =>
  Layer.effect(
    DatCatalog,
    loadIndex(root).pipe(
      Effect.map((index) =>
        DatCatalog.of({
          identify: (hashes) => Option.fromNullishOr(index.identify(hashes)),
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
