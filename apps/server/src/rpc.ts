import { AbsolutePath, CatalogEntries, DatCatalog, GameCatalog } from "@romserve/catalog"
import { DatCatalogError, JobId, RomserveRpcs } from "@romserve/rpc"
import type { ImportStatus } from "@romserve/rpc"
import { ImportFlow } from "@romserve/workflows"
import { Effect } from "effect"
import type { Layer } from "effect"
import type * as Rpc from "effect/unstable/rpc/Rpc"
import type * as RpcGroup from "effect/unstable/rpc/RpcGroup"

export type RpcHandlers = RpcGroup.HandlersFrom<RpcGroup.Rpcs<typeof RomserveRpcs>>
const jobs = new Map<JobId, ImportStatus>()
export const rpcHandlers = (
  handlers: RpcHandlers
): Layer.Layer<Rpc.ToHandler<RpcGroup.Rpcs<typeof RomserveRpcs>>> =>
  RomserveRpcs.toLayer(handlers) as unknown as Layer.Layer<
    Rpc.ToHandler<RpcGroup.Rpcs<typeof RomserveRpcs>>
  >
export const serviceRpcHandlers = (): Layer.Layer<
  Rpc.ToHandler<RpcGroup.Rpcs<typeof RomserveRpcs>>,
  never,
  CatalogEntries | DatCatalog | GameCatalog | ImportFlow
> =>
  RomserveRpcs.toLayer(
    Effect.gen(function*() {
      const entries = yield* CatalogEntries
      const catalog = yield* DatCatalog
      const gameCatalog = yield* GameCatalog
      const flow = yield* ImportFlow
      return {
        ...unavailableHandlers(),
        entries: () => entries.all,
        systems: () => Effect.succeed(catalog.systems),
        listUnmatched: () =>
          gameCatalog.listUnmatched().pipe(
            Effect.mapError((error) => new DatCatalogError({ reason: String(error) }))
          ),
        proposeMatch: ({ sha1, gameId }) =>
          gameCatalog.proposeMatch(sha1, gameId).pipe(
            Effect.mapError((error) => new DatCatalogError({ reason: String(error) }))
          ),
        confirmMatch: ({ sha1, gameId, tags }) =>
          gameCatalog.confirmMatch(sha1, gameId, tags).pipe(
            Effect.mapError((error) => new DatCatalogError({ reason: String(error) }))
          ),
        confirmStandalone: ({ sha1, title, tags }) =>
          gameCatalog.confirmStandalone(sha1, title, tags).pipe(
            Effect.mapError((error) => new DatCatalogError({ reason: String(error) }))
          ),
        tag: ({ sha1, tags }) =>
          gameCatalog.tag(sha1, tags).pipe(
            Effect.mapError((error) => new DatCatalogError({ reason: String(error) }))
          ),
        importDirectory: ({ path }: { readonly path: string }) =>
          Effect.gen(function*() {
            const id = JobId.make(crypto.randomUUID())
            jobs.set(id, {
              _tag: "Running",
              progress: { completed: 0, total: null, phase: "scanning" }
            })
            const operation = flow.importDirectory(AbsolutePath.make(path)).pipe(
              Effect.map((): ImportStatus => ({ _tag: "Completed", imported: 0 })),
              Effect.catch((_error: unknown): Effect.Effect<ImportStatus> =>
                Effect.succeed({ _tag: "Failed", error: "Import failed" })
              )
            )
            yield* Effect.forkDetach(
              operation.pipe(
                Effect.tap((status) => Effect.sync(() => jobs.set(id, status)))
              )
            )
            return { id }
          }),
        importStatus: ({ id }: { readonly id: JobId }) =>
          Effect.succeed(jobs.get(id) ?? { _tag: "Failed", error: "job not found" })
      }
    })
  ) as unknown as Layer.Layer<
    Rpc.ToHandler<RpcGroup.Rpcs<typeof RomserveRpcs>>,
    never,
    CatalogEntries | DatCatalog | GameCatalog | ImportFlow
  >
export const unavailableHandlers = (): RpcHandlers => {
  const unavailable = () =>
    Effect.fail(new DatCatalogError({ reason: "RPC handler not configured" }))
  return Object.fromEntries(
    [...RomserveRpcs.requests.keys()].map((tag) => [tag, unavailable])
  ) as unknown as RpcHandlers
}
