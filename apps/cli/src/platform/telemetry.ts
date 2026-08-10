import * as NodeSdk from "@effect/opentelemetry/NodeSdk"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import {
  BatchSpanProcessor,
  ConsoleSpanExporter,
  SimpleSpanProcessor
} from "@opentelemetry/sdk-trace-base"
import type { Layer } from "effect"

export type TelemetryConfig = {
  readonly serviceName: string
  readonly serviceVersion: string
  readonly endpoint: string | undefined
  readonly console: boolean
}

const processors = (config: TelemetryConfig) => {
  const otlp = config.endpoint === undefined
    ? []
    : [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${config.endpoint}/v1/traces` }))]

  const console = config.console ? [new SimpleSpanProcessor(new ConsoleSpanExporter())] : []

  return [...otlp, ...console]
}

export const layer = (config: TelemetryConfig): Layer.Layer<never> =>
  NodeSdk.layer(() => ({
    resource: {
      serviceName: config.serviceName,
      serviceVersion: config.serviceVersion
    },
    spanProcessor: processors(config)
  })) as unknown as Layer.Layer<never>

export const fromEnv = (): TelemetryConfig => ({
  serviceName: process.env["OTEL_SERVICE_NAME"] ?? "romserve-cli",
  serviceVersion: "0.0.0",
  endpoint: process.env["OTEL_EXPORTER_OTLP_ENDPOINT"],
  console: process.env["ROMSERVE_TRACE_CONSOLE"] === "1"
})

export const enabled = (config: TelemetryConfig): boolean =>
  config.endpoint !== undefined || config.console
