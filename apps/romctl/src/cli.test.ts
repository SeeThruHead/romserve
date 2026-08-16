import { Effect } from "effect"
import { describe, expect, test } from "vitest"
import { endpointGroups, endpointNames, parseArgs, renderOutput, runCli } from "./cli.ts"

describe("romctl", () => {
  test("requires a server URL before attempting transport", async () => {
    const result = await Effect.runPromise(runCli(["catalog", "entries"], {}))
    expect(result.code).toBe(2)
    expect(result.output).toMatchObject({ _tag: "MissingServerUrl" })
  })

  test("covers every RPC endpoint", () => {
    expect(endpointNames).toHaveLength(18)
    expect(Object.keys(endpointGroups)).toHaveLength(endpointNames.length)
  })

  test("parses payload options and renders compact JSON by default", () => {
    expect(
      parseArgs([
        "--url=http://server",
        "projection",
        "reconcile",
        "--path",
        "/out",
        "--desired",
        "[]"
      ], {})
    ).toMatchObject({
      url: "http://server",
      endpoint: "reconcile",
      options: { group: "projection", path: "/out", desired: "[]" }
    })
    expect(renderOutput({ ok: true }, false)).toBe("{\"ok\":true}")
    expect(renderOutput(undefined, false)).toBe("null")
    expect(renderOutput({ ok: true }, true)).toContain("\n")
  })

  test("parses confirmStandalone fields", () => {
    expect(
      parseArgs([
        "review",
        "confirmStandalone",
        "--sha1",
        "a".repeat(40),
        "--title",
        "Kaizo",
        "--tags",
        "[\"source:romhack\"]"
      ], {}).options
    ).toMatchObject({
      sha1: "a".repeat(40),
      title: "Kaizo",
      tags: "[\"source:romhack\"]"
    })
  })

  test("confirmStandalone is exposed as a review endpoint", () => {
    expect(endpointGroups.confirmStandalone).toBe("review")
  })
})
