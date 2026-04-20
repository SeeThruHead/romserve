#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Effect } from "effect"
import * as Command from "effect/unstable/cli/Command"
import { importCommand } from "./commands/import.ts"

const cli = Command.make("romserve").pipe(
  Command.withSubcommands([importCommand]),
)

Command.run(cli, { version: "0.0.0" }).pipe(
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
)
