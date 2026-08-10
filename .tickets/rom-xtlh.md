---
id: rom-xtlh
status: open
deps: [rom-htoz, rom-e07c, rom-28i3]
links: []
created: 2026-08-09T20:17:31Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [workflows]
---
# SyncTargetFlow orchestrator

Top-level orchestrator composing collection resolution, spec rendering, and projection writing. The only code that touches all three domains. VISION §5.

## Design

packages/workflows/src/SyncTargetFlow.ts, patterned after the existing ImportFlow:

  const syncCollection = (collectionId) => Effect.gen(function*() {
    const coll   = yield* SmartCollections.get(collectionId)
    const games  = yield* SmartCollectionEngine.resolve(coll.query, coll.seed)
    const specs  = yield* renderSpecs(games, coll.layout)
    return yield* ProjectionWriter.reconcile(coll.path, specs)
  })

The materialization mode is NOT a branch in this function. It selects which ProjectionWriter Layer is provided when the flow is constructed. There should be no if-statement on materialization anywhere in the flow.

SmartCollectionEngine must not import from targets; ProjectionWriter must not import from collections. This orchestrator is the single coupling point, by design.

Emit progress over the report for the WebSocket UI.

## Acceptance Criteria

- End-to-end test against a fixture library and a temp dir, run once with the symlink layer and once with the copy layer — SAME test body, only the Layer differs. This is the proof the abstraction holds.
- Zero conditionals on materialization in the flow
- Re-running is a no-op (reconcile reports all unchanged)
- Failure in any stage propagates as a typed error; partial projection failures come back in the report instead
- moon run workflows:typecheck workflows:test green

