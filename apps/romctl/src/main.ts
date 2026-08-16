#!/usr/bin/env bun
import { BunRuntime } from "@effect/platform-bun"
import { Effect } from "effect"
import { renderOutput, runCli } from "./cli.ts"

runCli(Bun.argv.slice(2)).pipe(
  Effect.tap(({ code, output }) =>
    Effect.sync(() => {
      process.stdout.write(`${renderOutput(output, Bun.argv.includes("--human"))}\n`)
      if (code !== 0) process.exit(code)
    })
  ),
  Effect.asVoid,
  BunRuntime.runMain
)
