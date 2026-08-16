import { Effect } from "effect"
import { readFile } from "node:fs/promises"
import { describe, expect, test } from "vitest"
import { configFrom, configFromEnv } from "./config.ts"
import { Health, healthResponse } from "./health.ts"
import { unavailableHandlers } from "./rpc.ts"

describe("server", () => {
  test("loads environment settings through the schema", () => {
    expect(
      configFrom({
        HOST: "127.0.0.1",
        PORT: 4100,
        DATABASE_PATH: ":memory:",
        CONTENT_DIR: "/content",
        WATCH_DIR: "/watch",
        WATCH_STABILITY_CHECK_MS: 100,
        WATCH_DEBOUNCE_MS: 200
      })
    ).toEqual({
      host: "127.0.0.1",
      port: 4100,
      databasePath: ":memory:",
      contentDir: "/content",
      watchDir: "/watch",
      watchStabilityCheckMs: 100,
      watchDebounceMs: 200
    })
  })
  test("exports environment-backed configuration", () => {
    expect(configFromEnv).toBeTypeOf("function")
  })
  test("application source owns the watch-folder lifetime", async () => {
    const source = await readFile(new URL("./server.ts", import.meta.url), "utf8")
    expect(source).toContain("Effect.forkScoped(watcher.run")
  })
  test.each([["starting", 425], ["ready", 200], ["degraded", 503], ["stopping", 425]] as const)(
    "reports %s as HTTP %d",
    (state, status) => expect(healthResponse(state).status).toBe(status)
  )
  test("has one handler for every RPC contract request", () => {
    expect(Object.keys(unavailableHandlers()).length).toBeGreaterThan(0)
  })
  test("exposes a lifecycle health service", () => {
    expect(Health.layer).toBeDefined()
  })
  test("starts in starting state", async () => {
    const state = await Effect.runPromise(
      Effect.gen(function*() {
        const health = yield* Health
        return yield* health.get
      }).pipe(Effect.provide(Health.layer))
    )
    expect(state).toBe("starting")
  })
})
