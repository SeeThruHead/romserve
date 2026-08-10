#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import * as Command from "effect/unstable/cli/Command"
import { importCommand } from "./commands/import.ts"
import * as Telemetry from "./platform/telemetry.ts"

const cli = Command.make("romserve").pipe(
  Command.withSubcommands([importCommand])
)

const telemetryConfig = Telemetry.fromEnv()

const platform = Telemetry.enabled(telemetryConfig)
  ? Layer.mergeAll(BunServices.layer, Telemetry.layer(telemetryConfig))
  : BunServices.layer

Command.run(cli, { version: "0.0.0" }).pipe(
  Effect.provide(platform),
  BunRuntime.runMain
)
