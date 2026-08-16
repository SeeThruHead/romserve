---
id: rom-eo6c
status: open
deps: [rom-i8jg]
links: []
created: 2026-08-15T22:13:58Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [telemetry, server]
---

# OpenTelemetry end to end, exported to Maple

A service that imports on its own is only debuggable through traces. Full OTel coverage — traces, metrics, logs — from the server, the watch folder and the RPC surface, exported to Maple (maple.dev).

Telemetry exists today but only for the CLI: apps/cli/src/platform/telemetry.ts builds a NodeSdk layer and is wired in main.ts. It is app-local and traces-only.

## Design

Keep @effect/opentelemetry/NodeSdk — it is already the integration in use and it is the Effect-native path. This is configuration and coverage, not a new library.

Verified Maple setup (2026-08-15, org 'sth org'):

endpoint https://ingest.maple.dev
paths /v1/traces, /v1/logs, /v1/metrics
auth Authorization: Bearer <ingest key>
keys MAPLE_INGEST_KEY (maple_pk_...) publishes; MAPLE_API_KEY (maple_ak_...) is the management API
both are in .env, which is gitignored. Never commit either.

A hand-rolled OTLP POST with that header returned 200, so the transport is confirmed. Maple's own /v2/services query returned a server-side error at the time of writing, so verify ingestion through the Maple UI rather than that endpoint.

Move telemetry out of apps/cli into somewhere both deployables use. It is platform, not application: it constructs IO and reads the environment, so it belongs in a shell, and by the rom-6qsa rule it must not end up inside a domain.

Keep the existing BestEffortExporter behaviour. Telemetry must never fail an import — a dead collector should cost a dropped span, not a failed run.

Spans exist across the domains already (store/Hasher.hashFile, and the full-sync trace test in workflows), so the coverage work is the new surfaces: RPC call spans with the method as the span name, watch-folder batch spans with a child per file, and startup/migration spans.

Metrics worth having from the start, because they are what you actually watch on a homelab box: files imported, bytes hashed, review queue depth, collection resolve duration, projection reconcile counts.

## Acceptance Criteria

- Server, watch folder and RPC calls all emit traces, and a single import is one connected trace from file event to catalog write
- Traces, metrics and logs all reach Maple and are visible in its UI
- Endpoint and key come from the environment; no key appears in any tracked file
- A collector that is down or wrong drops spans and does not fail or slow an import
- Telemetry setup is shared by both deployables and lives in a shell, not a domain
- Service name distinguishes romserve-server from romserve-cli in Maple

## Notes

**2026-08-15T23:17:06Z**

Shared shell telemetry configuration and best-effort OTLP traces added and tested (4 passed). Maple external verification and full metrics/log export remain incomplete.
