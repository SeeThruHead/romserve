import { RomFormat } from "@romserve/kernel"
import { Context, Effect, Layer, Match, Option, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import { ImportReviewRepository } from "./repository/ImportReviewRepository.ts"
import { RomRepository } from "./repository/RomRepository.ts"
import { RomTagRepository } from "./repository/RomTagRepository.ts"
import type { ImportOutcome, Matched, Unmatched } from "./schema/import-outcome.ts"
import { Iso8601 } from "./schema/primitives.ts"
import type { Rom, RomTag } from "./schema/rows.ts"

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
  static Default: Layer.Layer<
    GameCatalog,
    never,
    Client.SqlClient | RomRepository | RomTagRepository | ImportReviewRepository
  > = Layer.effect(GameCatalog)(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient
      const roms = yield* RomRepository
      const romTags = yield* RomTagRepository
      const reviews = yield* ImportReviewRepository

      const writeMatched = (o: Matched): Effect.Effect<void, Schema.SchemaError | SqlError> =>
        Effect.gen(function*() {
          const rom: Rom = {
            _tag: "Identified",
            sha1: o.sha1,
            gameId: o.gameId,
            system: o.system,
            sourcePath: o.sourcePath,
            displayNameOverride: null,
            part: null,
            sizeBytes: 0,
            format: formatFromPath(o.sourcePath)
          }
          yield* roms.upsert(rom)
          const tags: ReadonlyArray<RomTag> = o.tags.map((t) => ({
            sha1: o.sha1,
            tag: t,
            origin: "dat" as const
          }))
          yield* romTags.insertMany(tags)
        })

      const writeUnmatched = (o: Unmatched): Effect.Effect<void, Schema.SchemaError | SqlError> =>
        Effect.gen(function*() {
          // Rom.system is non-nullable; when inference provides no system we
          // cannot materialize the roms row. The import_review row carries the
          // sha1 either way, which is what the invariant hangs on.
          if (o.proposedSystem !== null) {
            const rom: Rom = {
              _tag: "Unidentified",
              sha1: o.sha1,
              system: o.proposedSystem,
              sourcePath: o.sourcePath,
              displayNameOverride: null,
              part: null,
              sizeBytes: 0,
              format: formatFromPath(o.sourcePath)
            }
            yield* roms.upsert(rom)
          }
          const existing = yield* reviews.findBySha1(o.sha1)
          if (Option.isNone(existing)) {
            yield* reviews.insert({
              sha1: o.sha1,
              sourcePath: o.sourcePath,
              proposedSystem: o.proposedSystem,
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
  )
}
