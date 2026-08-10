---
id: rom-vhav
status: closed
deps: []
links: []
created: 2026-08-10T07:28:36Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---

# Rename renderSpecs to planProjection

The name does not say what it does. Given a resolved game list and a layout it produces the file paths that should exist — 'Chrono Trigger' + '{system}/{title}.{ext}' -> 'snes/Chrono Trigger.sfc'. Pure, no IO.

## Design

Rename renderSpecs -> planProjection, RenderResult -> ProjectionPlan, RenderCollision -> PlannedCollision, SkippedCandidate unchanged. Update packages/workflows/README.md accordingly.

The three-step vocabulary should read: the engine picks WHICH games, planProjection decides WHAT THEY ARE CALLED, the writer PUTS THEM THERE.

## Acceptance Criteria

- Symbol and file renamed, all references updated
- workflows README describes the three steps in that vocabulary
- Full suite green
