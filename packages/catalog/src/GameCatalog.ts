import { Context, Effect, Layer, Match, Option, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import { ImportReviewRepository } from "./repository/ImportReviewRepository.ts"
import { RomRepository } from "./repository/RomRepository.ts"
import { RomTagRepository } from "./repository/RomTagRepository.ts"
import type { ImportOutcome, Matched, Unmatched } from "./schema/import-outcome.ts"
import { Iso8601 } from "./schema/primitives.ts"
import type { Rom, RomTag } from "./schema/rows.ts"
import { RomFormat } from "./values.ts"

const decodeRomFormat = Schema.decodeUnknownOption(RomFormat)

const formatFromPath = (path: string): RomFormat | null => {
  const idx = path.lastIndexOf(".")
  if (idx < 0) return null
  return Option.getOrNull(decodeRomFormat(path.slice(idx + 1).toLowerCase()))
}

export class GameCatalog extends Context.Service<GameCatalog, {
  readonly persistImport: (
    outcomes: ReadonlyArray<ImportOutcome>
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/GameCatalog") {
  /**
   * Everything the catalog needs to persist an import, wired from a database
   * and nothing else. Its repositories are its own business: a caller that had
   * to assemble them would know what tables it keeps, and could never be handed
   * a catalog written in another language.
   */
  static layer: Layer.Layer<GameCatalog, never, Client.SqlClient> = Layer.effect(GameCatalog)(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient
      const roms = yield* RomRepository
      const romTags = yield* RomTagRepository
      const reviews = yield* ImportReviewRepository

      const writeMatched = (o: Matched): Effect.Effect<void, Schema.SchemaError | SqlError> =>
        Effect.gen(function*() {
          const rom: Rom = {
            _tag: "Unidentified",
            sha1: o.sha1,
            canonicalSha1: o.canonicalSha1,
            encoding: o.encoding,
            system: o.system,
            sourcePath: o.sourcePath,
            displayNameOverride: o.canonicalName,
            part: null,
            sizeBytes: o.sizeBytes,
            format: formatFromPath(o.sourcePath)
          }
          const stored = yield* roms.upsert(rom)
          // Its tags reference the rom by sha1. If the rom was not stored,
          // because another encoding of this game already is, the tags would be
          // a foreign key to nothing.
          if (stored === "already-held") return
          const tags: ReadonlyArray<RomTag> = o.tags.map((t) => ({
            sha1: o.sha1,
            tag: t,
            origin: "dat" as const
          }))
          yield* romTags.insertMany(tags)
        })

      const writeUnmatched = (o: Unmatched): Effect.Effect<void, Schema.SchemaError | SqlError> =>
        Effect.gen(function*() {
          // Every scanned file enters the catalog. Failing to identify it is a
          // fact about the DATs, not a reason to lose the rom.
          const rom: Rom = {
            _tag: "Unidentified",
            sha1: o.sha1,
            canonicalSha1: o.canonicalSha1,
            encoding: o.encoding,
            system: o.system,
            sourcePath: o.sourcePath,
            displayNameOverride: null,
            part: null,
            sizeBytes: o.sizeBytes,
            format: formatFromPath(o.sourcePath)
          }
          const stored = yield* roms.upsert(rom)
          if (stored === "already-held") return

          const existing = yield* reviews.findBySha1(o.sha1)
          if (Option.isNone(existing)) {
            yield* reviews.insert({
              sha1: o.sha1,
              sourcePath: o.sourcePath,
              proposedSystem: o.system,
              proposedTags: o.proposedTags,
              discoveredAt: Iso8601.make(new Date().toISOString())
            })
          }
        })

      const writeOne = Match.typeTags<
        ImportOutcome,
        Effect.Effect<void, Schema.SchemaError | SqlError>
      >()({
        Matched: writeMatched,
        Unmatched: writeUnmatched
      })

      return {
        persistImport: (outcomes) =>
          sql.withTransaction(Effect.forEach(outcomes, writeOne, { discard: true })).pipe(
            Effect.tap(() =>
              Effect.annotateCurrentSpan({
                "import.outcomes": outcomes.length,
                "import.matched": outcomes.filter((o) => o._tag === "Matched").length,
                "import.unmatched": outcomes.filter((o) => o._tag === "Unmatched").length
              })
            ),
            Effect.withSpan("catalog/GameCatalog.persistImport")
          )
      }
    })
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        RomRepository.Default,
        RomTagRepository.Default,
        ImportReviewRepository.Default
      )
    )
  )
}
