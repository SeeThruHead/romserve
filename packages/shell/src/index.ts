import * as NodeSdk from "@effect/opentelemetry/NodeSdk"
import { ExportResultCode } from "@opentelemetry/core"
import type { ExportResult } from "@opentelemetry/core"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor
} from "@opentelemetry/sdk-trace-base"
import type { ReadableSpan, SpanExporter } from "@opentelemetry/sdk-trace-base"
import type { Layer } from "effect"

const DEFAULT_MAPLE_ENDPOINT = "https://ingest.maple.dev"

export type TelemetryConfig =
  | { readonly _tag: "Disabled" }
  | {
    readonly _tag: "Enabled"
    readonly serviceName: string
    readonly serviceVersion: string
    readonly endpoint: string
    readonly ingestKey?: string
    readonly console: boolean
  }

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, "")

export const fromEnv = (defaultServiceName: string): TelemetryConfig =>
  process.env["OTEL_SDK_DISABLED"] === "true" ? { _tag: "Disabled" } : {
    _tag: "Enabled",
    serviceName: process.env["OTEL_SERVICE_NAME"] ?? defaultServiceName,
    serviceVersion: process.env["APP_VERSION"] ?? "0.0.0",
    endpoint: trimTrailingSlash(
      process.env["MAPLE_ENDPOINT"] ?? process.env["OTEL_EXPORTER_OTLP_ENDPOINT"] ??
        DEFAULT_MAPLE_ENDPOINT
    ),
    ingestKey: process.env["MAPLE_INGEST_KEY"],
    console: process.env["ROMSERVE_TRACE_CONSOLE"] === "1"
  }

export class BestEffortExporter implements SpanExporter {
  constructor(private readonly inner: SpanExporter) {}

  export(spans: Array<ReadableSpan>, done: (result: ExportResult) => void): void {
    try {
      this.inner.export(spans, () => done({ code: ExportResultCode.SUCCESS }))
    } catch {
      done({ code: ExportResultCode.SUCCESS })
    }
  }

  shutdown(): Promise<void> {
    return this.inner.shutdown().catch(() => {})
  }

  forceFlush(): Promise<void> {
    return this.inner.forceFlush?.().catch(() => {}) ?? Promise.resolve()
  }
}

export type EnabledTelemetry = Extract<TelemetryConfig, { _tag: "Enabled" }>

export const layer = (config: EnabledTelemetry): Layer.Layer<never> =>
  NodeSdk.layer(() => ({
    resource: { serviceName: config.serviceName, serviceVersion: config.serviceVersion },
    spanProcessor: [
      new BatchSpanProcessor(
        new BestEffortExporter(
          new OTLPTraceExporter({
            url: `${config.endpoint}/v1/traces`,
            headers: config.ingestKey ? { Authorization: `Bearer ${config.ingestKey}` } : undefined
          })
        )
      ),
      ...(config.console ? [new SimpleSpanProcessor(new ConsoleSpanExporter())] : [])
    ]
  })) as unknown as Layer.Layer<never>
