import { CatalogEntries, DatCatalog, GameCatalog } from "@romserve/catalog"
import { RomserveRpcs } from "@romserve/rpc"
import { ImportFlow } from "@romserve/workflows"
import { Effect, Layer, Option } from "effect"
import { describe, expect, test } from "vitest"
import { serviceRpcHandlers } from "./rpc.ts"

const calls: Array<string> = []
const reviewCalls: Array<string> = []
const services = Layer.mergeAll(
  Layer.succeed(CatalogEntries, { all: Effect.succeed([]) }),
  Layer.succeed(DatCatalog, {
    identify: () => Option.none(),
    lookupBySha1: () => Option.none(),
    lookupByCrc32: () => Option.none(),
    lookupByMd5: () => Option.none(),
    systems: [],
    size: 0
  }),
  Layer.succeed(ImportFlow, { importDirectory: (path) => Effect.sync(() => calls.push(path)) }),
  Layer.succeed(GameCatalog, {
    persistImport: () => Effect.void,
    listUnmatched: () =>
      Effect.sync(() => {
        reviewCalls.push("list")
        return []
      }),
    proposeMatch: () =>
      Effect.sync(() => {
        reviewCalls.push("propose")
        return {
          id: 1,
          sha1: "a".repeat(40),
          sourcePath: "/roms/a.sfc",
          proposedSystem: "snes",
          proposedGameId: 42,
          proposedTags: [],
          discoveredAt: "2026-01-01T00:00:00Z",
          filename: "a.sfc",
          parentFolder: "/roms",
          sizeBytes: 1
        } as never
      }),
    confirmMatch: () =>
      Effect.sync(() => {
        reviewCalls.push("confirm")
      }),
    confirmStandalone: () => Effect.void,
    tag: () =>
      Effect.sync(() => {
        reviewCalls.push("tag")
      })
  })
)

const handler = (
  tag:
    | "entries"
    | "systems"
    | "importDirectory"
    | "importStatus"
    | "listUnmatched"
    | "proposeMatch"
    | "confirmMatch"
    | "confirmStandalone"
    | "tag",
  id?: string
) =>
  Effect.gen(function*() {
    const run = yield* RomserveRpcs.accessHandler(tag)
    const payload = tag === "importDirectory"
      ? { path: "/roms" }
      : tag === "listUnmatched"
      ? undefined
      : tag === "proposeMatch"
      ? { sha1: "a".repeat(40), gameId: 42 }
      : tag === "confirmMatch"
      ? { sha1: "a".repeat(40), gameId: 42, tags: [] }
      : tag === "confirmStandalone"
      ? { sha1: "a".repeat(40), title: "Kaizo", tags: [] }
      : tag === "tag"
      ? { sha1: "a".repeat(40), tags: [] }
      : tag === "importStatus"
      ? { id: id as never }
      : undefined
    return yield* run(payload as never, {
      client: {} as never,
      requestId: 1 as never,
      headers: {} as never
    })
  }).pipe(Effect.provide(serviceRpcHandlers().pipe(Layer.provide(services))))

describe("RPC handlers", () => {
  test("entries invokes the catalog entries service", async () => {
    await expect(Effect.runPromise(handler("entries"))).resolves.toEqual([])
  })

  test("systems invokes the DAT catalog service", async () => {
    await expect(Effect.runPromise(handler("systems"))).resolves.toEqual([])
  })

  test("importDirectory invokes the import flow", async () => {
    await Effect.runPromise(handler("importDirectory"))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(calls).toEqual(["/roms"])
  })

  test("importStatus reports an unknown job honestly", async () => {
    await expect(Effect.runPromise(handler("importStatus", "missing"))).resolves.toEqual({
      _tag: "Failed",
      error: "job not found"
    })
  })

  test("importStatus reports a running import job", async () => {
    const job = await Effect.runPromise(handler("importDirectory")) as { readonly id: string }
    await expect(Effect.runPromise(handler("importStatus", job.id))).resolves.toEqual({
      _tag: "Running",
      progress: { completed: 0, total: null, phase: "scanning" }
    })
  })

  test("confirmStandalone invokes the catalog review service", async () => {
    await expect(Effect.runPromise(handler("confirmStandalone"))).resolves.toBeUndefined()
  })

  test("routes every remaining review operation", async () => {
    await Effect.runPromise(handler("listUnmatched"))
    await Effect.runPromise(handler("proposeMatch"))
    await Effect.runPromise(handler("confirmMatch"))
    await Effect.runPromise(handler("tag"))
    expect(reviewCalls).toEqual(["list", "propose", "confirm", "tag"])
  })
})
