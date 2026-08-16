#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { fromEnv, layer } from "@romserve/shell"
import { Effect, Layer } from "effect"
import * as Command from "effect/unstable/cli/Command"
import { collectionCommand } from "./commands/collection.ts"
import { importCommand } from "./commands/import.ts"
import { projectCommand } from "./commands/project.ts"

const cli = Command.make("romserve-local").pipe(
  Command.withDescription(
    "Run in-process against a local database; talks to no server."
  ),
  Command.withSubcommands([importCommand, collectionCommand, projectCommand])
)

const telemetry = fromEnv("romserve-cli")

const platform = telemetry._tag === "Disabled"
  ? BunServices.layer
  : Layer.mergeAll(BunServices.layer, layer(telemetry))

Command.run(cli, { version: "0.0.0" }).pipe(
  Effect.provide(platform),
  BunRuntime.runMain
)
