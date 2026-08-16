import { describe, expect, test } from "vitest"
import { BestEffortExporter, fromEnv, layer } from "./index.ts"

describe("shell telemetry configuration", () => {
  test("uses Maple defaults and a deployable service name", () => {
    const previous = { ...process.env }
    delete process.env["OTEL_SDK_DISABLED"]
    delete process.env["OTEL_SERVICE_NAME"]
    delete process.env["OTEL_EXPORTER_OTLP_ENDPOINT"]
    delete process.env["MAPLE_ENDPOINT"]
    try {
      expect(fromEnv("romserve-server")).toMatchObject({
        _tag: "Enabled",
        serviceName: "romserve-server",
        endpoint: "https://ingest.maple.dev"
      })
    } finally {
      process.env = previous
    }
  })

  test("honors disable and bearer-key settings", () => {
    process.env["OTEL_SDK_DISABLED"] = "true"
    expect(fromEnv("romserve-cli")).toEqual({ _tag: "Disabled" })
    delete process.env["OTEL_SDK_DISABLED"]
    process.env["MAPLE_ENDPOINT"] = "https://collector.example/"
    process.env["MAPLE_INGEST_KEY"] = "test-key"
    try {
      expect(fromEnv("romserve-cli")).toMatchObject({
        endpoint: "https://collector.example",
        ingestKey: "test-key"
      })
    } finally {
      delete process.env["MAPLE_ENDPOINT"]
      delete process.env["MAPLE_INGEST_KEY"]
    }
  })

  test("turns exporter failures into successful drops", async () => {
    const exporter = new BestEffortExporter({
      export: (_spans, done) => done({ code: 1 }),
      shutdown: () => Promise.reject(new Error("collector down"))
    })
    const result = await new Promise<number>((resolve) =>
      exporter.export([], (value) => resolve(value.code))
    )
    expect(result).toBe(0)
    await expect(exporter.shutdown()).resolves.toBeUndefined()
  })

  test("builds an enabled telemetry layer", () => {
    expect(layer({
      _tag: "Enabled",
      serviceName: "romserve-test",
      serviceVersion: "0.0.0",
      endpoint: "https://collector.example",
      console: false
    })).toBeDefined()
  })
})
