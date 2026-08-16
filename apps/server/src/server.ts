import { BunHttpServer } from "@effect/platform-bun"
import { CatalogEntries, DatCatalogLive, GameCatalog } from "@romserve/catalog"
import { RomserveRpcs } from "@romserve/rpc"
import { AbsolutePath, CasWriter, ContainerReader, HasherLive } from "@romserve/store"
import { ImportFlow, WatchFolder } from "@romserve/workflows"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/unstable/http"
import * as RpcSerialization from "effect/unstable/rpc/RpcSerialization"
import * as RpcServer from "effect/unstable/rpc/RpcServer"
import * as ChdmanExtractor from "../../cli/src/platform/ChdmanExtractor.ts"
import * as Database from "../../cli/src/platform/database.ts"
import * as Migrator from "../../cli/src/platform/migrator.ts"
import * as NodeDatSource from "../../cli/src/platform/NodeDatSource.ts"
import * as NodeFiles from "../../cli/src/platform/NodeFiles.ts"
import type { ServerConfig } from "./config.ts"
import { Health } from "./health.ts"
import * as WatchFolderPlatform from "./platform/WatchFolder.ts"
import { type RpcHandlers, rpcHandlers, serviceRpcHandlers } from "./rpc.ts"

export const makeApplication = (
  config: ServerConfig,
  handlers?: RpcHandlers
) => {
  const database = Database.layer({ filename: config.databasePath })
  const files = NodeFiles.layer
  const catalog = DatCatalogLive.pipe(
    Layer.provide(NodeDatSource.layer(NodeDatSource.packagedDatsDir()))
  )
  const importer = ImportFlow.layer({
    classify: ({ hashes, path }) => ({
      _tag: "Unmatched" as const,
      sha1: hashes.sha1,
      canonicalSha1: hashes.sha1,
      encoding: "raw" as const,
      system: "pc" as const,
      sourcePath: path,
      sizeBytes: hashes.sizeBytes,
      proposedTags: []
    })
  }).pipe(
    Layer.provide(HasherLive.pipe(Layer.provide(files))),
    Layer.provide(
      ContainerReader.layer.pipe(Layer.provide(Layer.mergeAll(files, ChdmanExtractor.layer)))
    ),
    Layer.provide(
      CasWriter.layer({ storeRoot: AbsolutePath.make(`${config.contentDir}/store`) }).pipe(
        Layer.provide(Layer.mergeAll(files, HasherLive.pipe(Layer.provide(files))))
      )
    ),
    Layer.provideMerge(GameCatalog.layer)
  )
  const watcher = WatchFolder.layer({
    stabilityCheck: config.watchStabilityCheckMs,
    debounce: config.watchDebounceMs
  }).pipe(
    Layer.provide(WatchFolderPlatform.layer({
      statePath: AbsolutePath.make(`${config.contentDir}/watch-folder.json`),
      pollIntervalMs: Math.max(250, config.watchDebounceMs)
    })),
    Layer.provide(importer)
  )
  const rpc = RpcServer.toHttpEffect(RomserveRpcs).pipe(
    Effect.provide(handlers ? rpcHandlers(handlers) : serviceRpcHandlers()),
    Effect.provide(CatalogEntries.layer),
    Effect.provide(catalog),
    Effect.provide(importer),
    Effect.provide(RpcSerialization.layerJsonRpc()),
    Effect.scoped
  )
  const healthRoute = (path: "/health" | "/ready") =>
    HttpRouter.add(
      "GET",
      path,
      Effect.gen(function*() {
        const state = yield* (yield* Health).get
        return HttpServerResponse.text(JSON.stringify({ status: state }), {
          status: state === "ready" ? 200 : state === "degraded" ? 503 : 425,
          contentType: "application/json"
        })
      })
    )
  const rpcRoute = HttpRouter.add(
    "POST",
    "/rpc",
    Effect.gen(function*() {
      const handler = yield* rpc
      return yield* handler
    })
  )
  const routes = Layer.mergeAll(healthRoute("/health"), healthRoute("/ready"), rpcRoute)
  const httpServer = HttpRouter.serve(routes, { disableListenLog: true }).pipe(
    Layer.provide(BunHttpServer.layer({
      hostname: config.host,
      port: config.port,
      gracefulShutdownTimeout: "20 seconds"
    })),
    Layer.provideMerge(Health.layer)
  )
  return Layer.mergeAll(
    watcher,
    httpServer
  ).pipe(Layer.provide(Migrator.layer), Layer.provideMerge(database))
}

export const runApplication = (config: ServerConfig, handlers?: RpcHandlers) =>
  Effect.gen(function*() {
    const health = yield* Health
    const watcher = yield* WatchFolder
    yield* Effect.forkScoped(watcher.run(AbsolutePath.make(config.watchDir)))
    yield* health.set("ready")
    yield* Effect.never
  }).pipe(Effect.provide(makeApplication(config, handlers)), Effect.scoped) as Effect.Effect<
    void,
    unknown,
    never
  >
