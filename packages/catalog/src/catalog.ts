import { Context, Effect, Layer, Option, Schema } from "effect"
import { DatIndex } from "./dat/index.ts"
import type { DatMatch } from "./dat/index.ts"
import { parseAnyDat } from "./dat/parse.ts"
import type { DatName } from "./dat/parse.ts"
import { DatSource } from "./DatSource.ts"
import type { Digests } from "./schema/primitives.ts"
import type { Crc32, Md5, Sha1 } from "./values.ts"

export class DatCatalogError extends Schema.TaggedError<DatCatalogError>()("DatCatalogError", {
  reason: Schema.String,
  cause: Schema.optionalKey(Schema.Unknown)
}) {}

export class DatCatalog extends Context.Service<DatCatalog, {
  readonly identify: (hashes: Digests) => Option.Option<DatMatch>
  readonly lookupBySha1: (sha1: Sha1) => Option.Option<DatMatch>
  readonly lookupByCrc32: (crc32: Crc32) => Option.Option<DatMatch>
  readonly lookupByMd5: (md5: Md5) => Option.Option<DatMatch>
  readonly systems: ReadonlyArray<DatName>
  readonly size: number
}>()("DatCatalog") {}

const loadIndex = (
  source: DatSource["Service"]
): Effect.Effect<DatIndex, DatCatalogError> =>
  source.all.pipe(
    Effect.flatMap((texts) => Effect.forEach(texts, (text) => Effect.try(() => parseAnyDat(text)))),
    Effect.map((dats) => DatIndex.fromMany(dats)),
    Effect.mapError((cause) =>
      new DatCatalogError({ reason: "Failed to load the DAT catalog", cause })
    ),
    Effect.tap((index) => Effect.annotateCurrentSpan("dat.systems", index.systems.length)),
    Effect.withSpan("catalog/DatCatalog.loadIndex")
  )

/**
 * Built from whatever DATs the shell hands over. The catalog never learns where
 * they came from.
 */
export const DatCatalogLive: Layer.Layer<DatCatalog, DatCatalogError, DatSource> = Layer.effect(
  DatCatalog
)(
  Effect.gen(function*() {
    const source = yield* DatSource
    return yield* loadIndex(source).pipe(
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
  })
)
