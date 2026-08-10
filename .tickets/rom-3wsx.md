---
id: rom-3wsx
status: open
deps: []
links: []
created: 2026-08-10T07:28:36Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---
# OpenTelemetry across every action

100% OTEL. Effect gives it for free, so there is no reason not to have it. The exporter connection is a platform concern supplied by the shell.

## Design

Use Effect.fn as the default: Effect.fn("collections/resolve")(function*() { ... }) creates a span per call with no ceremony. Every service method becomes a span.

Effect.withSpan for ad-hoc regions inside a function that are worth separating.

Effect.annotateSpans at flow entry for fiber-wide context — it applies to every span created downstream in that fiber, which is what you want for stamping collection.id and target.path once per sync and having them appear on everything beneath. Effect.annotateCurrentSpan only decorates the span you are already in; use it for a value discovered mid-function.

Span naming: <domain>/<operation>, matching the Service keys already in use.

IMPORTANT — do not create a span per file. The projection writer deliberately avoids per-item fibers; 200k spans would cost far more than the syscalls they measure. Instrument at chunk boundaries and put counts on the span as attributes (created, unchanged, removed, failed). ~40 spans for a 200k projection, and every useful number is still there.

The tracer layer is provided by the shell at mount, exactly like the SqlClient. Domains require it, never construct it.

## Acceptance Criteria

- Every public Service method is an Effect.fn with a span
- syncCollection annotates collection id and path via annotateSpans at entry
- Writer spans are per chunk, not per file, and carry counts as attributes
- Resolution spans carry candidate counts in and out
- Tracer supplied by the shell; no domain constructs one
- A test asserts spans are emitted for a full sync (in-memory span exporter)

