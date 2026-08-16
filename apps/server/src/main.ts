#!/usr/bin/env bun
import { BunRuntime } from "@effect/platform-bun"
import { fromEnv, layer } from "@romserve/shell"
import { Effect } from "effect"
import { configFromEnv } from "./config.ts"
import { runApplication } from "./server.ts"

const telemetry = fromEnv("romserve-server")
const application = runApplication(configFromEnv())
;(telemetry._tag === "Disabled" ? application : application.pipe(Effect.provide(layer(telemetry))))
  .pipe(
    BunRuntime.runMain
  )
