import { BunChildProcessSpawner, BunFileSystem, BunPath } from "@effect/platform-bun"
import { CatalogEntries } from "@romserve/catalog"
import { SmartCollectionEngine, SmartCollections } from "@romserve/collections"
import type { CollectionId, SmartCollectionRow } from "@romserve/collections"
import {
  type ProjectionWriter,
  RsyncBinary,
  RsyncProjection,
  SymlinkProjection
} from "@romserve/projection"
import { AbsolutePath } from "@romserve/store"
import { CatalogLibrary, previewCollection, projectCollection } from "@romserve/workflows"
import { Console, Effect, Layer, Option } from "effect"
import * as Argument from "effect/unstable/cli/Argument"
import * as Command from "effect/unstable/cli/Command"
import * as Flag from "effect/unstable/cli/Flag"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"
import * as NodeProjectionFs from "../platform/NodeProjectionFs.ts"
import { collectionIdOf, defaultDb, defaultStagingRoot, defaultStoreRoot } from "./paths.ts"
import { renderPreview } from "./renderProjection.ts"

export type ProjectConfig = {
  readonly db: string
  readonly storeRoot: string
  readonly stagingRoot: string
}

const catalog = (config: ProjectConfig) =>
  SmartCollectionEngine.layer.pipe(
    Layer.provideMerge(SmartCollections.layer),
    Layer.provideMerge(CatalogLibrary.layer.pipe(Layer.provide(CatalogEntries.layer))),
    Layer.provide(Migrator.layer),
    Layer.provideMerge(Database.layer({ filename: config.db }))
  )

/**
 * Which writer runs is the collection's own `materialization`, decided here
 * because a Layer choice belongs to the shell. Nothing downstream branches on
 * it — the flow only ever sees a ProjectionWriter.
 */
export const writerFor = (
  row: SmartCollectionRow,
  config: ProjectConfig
): Layer.Layer<ProjectionWriter> => (row.materialization === "virtual"
  ? SymlinkProjection.layer({ storeRoot: AbsolutePath.make(config.storeRoot) }).pipe(
    Layer.provide(NodeProjectionFs.layer)
  )
  : RsyncProjection.layer({
    storeRoot: AbsolutePath.make(config.storeRoot),
    stagingRoot: AbsolutePath.make(config.stagingRoot)
  }).pipe(
    Layer.provide(
      Layer.mergeAll(
        NodeProjectionFs.layer,
        RsyncBinary.layer.pipe(
          Layer.provide(
            BunChildProcessSpawner.layer.pipe(
              Layer.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer))
            )
          )
        )
      )
    )
  ))

export const previewProjection = (
  id: CollectionId,
  config: ProjectConfig
): Effect.Effect<string, unknown> =>
  previewCollection(id).pipe(
    Effect.map(renderPreview),
    Effect.provide(catalog(config))
  )

export const runProjection = (
  id: CollectionId,
  config: ProjectConfig
): Effect.Effect<string, unknown> =>
  Effect.gen(function*() {
    const collections = yield* SmartCollections
    const found = yield* collections.get(id)
    const row = yield* Option.match(found, {
      onNone: () => Effect.fail(new Error(`collection ${id} does not exist`)),
      onSome: (value) => Effect.succeed(value)
    })

    const outcome = yield* projectCollection(id).pipe(
      Effect.provide(writerFor(row, config))
    )

    return [
      `${outcome.path}  —  collection ${outcome.collectionId}`,
      `${outcome.report.created} written, ${outcome.report.unchanged} unchanged, ${outcome.report.removed} removed`,
      `${outcome.resolved} game(s) resolved, ${outcome.skipped.length} skipped, ${outcome.dropped.length} dropped to fit, ${outcome.collisions.length} collision(s), ${outcome.report.failed.length} failed`
    ].join("\n")
  }).pipe(Effect.provide(catalog(config)))

const idArgument = Argument.integer("collection").pipe(
  Argument.withDescription("Collection id to project.")
)

const dryRunFlag = Flag.boolean("dry-run").pipe(
  Flag.withDescription("Print the tree the query produces without writing anything.")
)

const dbFlag = Flag.file("db").pipe(
  Flag.withDescription(`Catalog sqlite database file (default: ${defaultDb}).`),
  Flag.withDefault(defaultDb)
)

const storeRootFlag = Flag.directory("store-root").pipe(
  Flag.withDescription(`CAS store root directory (default: ${defaultStoreRoot}).`),
  Flag.withDefault(defaultStoreRoot)
)

const stagingRootFlag = Flag.directory("staging-root").pipe(
  Flag.withDescription(
    `Where a materialized projection builds its named tree (default: ${defaultStagingRoot}).`
  ),
  Flag.withDefault(defaultStagingRoot)
)

export const projectCommand = Command.make(
  "project",
  {
    collection: idArgument,
    dryRun: dryRunFlag,
    db: dbFlag,
    storeRoot: storeRootFlag,
    stagingRoot: stagingRootFlag
  },
  ({ collection, db, dryRun, stagingRoot, storeRoot }) => {
    const config: ProjectConfig = { db, storeRoot, stagingRoot }

    return collectionIdOf(collection).pipe(
      Effect.flatMap((id) => dryRun ? previewProjection(id, config) : runProjection(id, config)),
      Effect.flatMap(Console.log),
      Effect.tap(() => dryRun ? Console.log("\n(dry-run: nothing was written.)") : Effect.void),
      Effect.withSpan("cli/project", {
        attributes: { "project.collection": collection, "project.dryRun": dryRun }
      })
    )
  }
)
