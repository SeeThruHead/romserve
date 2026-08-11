#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import * as Command from "effect/unstable/cli/Command"
import { collectionCommand } from "./commands/collection.ts"
import { importCommand } from "./commands/import.ts"
import { projectCommand } from "./commands/project.ts"
import * as Telemetry from "./platform/telemetry.ts"

const cli = Command.make("romserve").pipe(
  Command.withSubcommands([importCommand, collectionCommand, projectCommand])
)

const telemetry = Telemetry.fromEnv()

const platform = telemetry._tag === "Disabled"
  ? BunServices.layer
  : Layer.mergeAll(BunServices.layer, Telemetry.layer(telemetry))

Command.run(cli, { version: "0.0.0" }).pipe(
  Effect.provide(platform),
  BunRuntime.runMain
)
