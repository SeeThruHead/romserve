---
id: rom-3wsx
status: closed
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

## Decisions taken during implementation

- **`Effect.fn` where the body is a generator, `Effect.withSpan` where it is a
  pipeline.** `Effect.fn`'s post-processing arguments cannot see the function's
  parameters, so a method that needs `annotateSpans(key, thatParameter)` is
  written as a pipeline instead. Both produce a span; the rule "every action is
  a span" is what matters, not which combinator gets there.
- **`annotateSpans` wraps an effect, it is not yieldable.** `annotateCurrentSpan`
  returns `Effect<void>` and can be yielded; `annotateSpans` is a combinator
  applied to an effect and covers every span created beneath it in that fiber.
- **Writer spans are per operation with counts as attributes**, never per file —
  one span for a 200k projection instead of 200,000.
- **No OTEL exporter is wired yet.** The instrumentation is complete and proven
  by `Tracing.test.ts`, which installs a recording `Tracer` and asserts span
  names, attribute counts, and fiber-wide propagation of `collection.id`.
  Exporting to a real collector needs `@effect/opentelemetry`, which is not a
  dependency yet; that is shell wiring (`apps/cli`) and a separate piece of work.
