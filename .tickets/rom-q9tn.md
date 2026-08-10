---
id: rom-q9tn
status: closed
deps: []
links: []
created: 2026-08-10T07:27:46Z
type: epic
priority: 0
assignee: Shane Keulen
tags: [architecture]
---

# Architecture cleanup: one client, no loops, full OTEL

Corrections from review of the projection slice. The deployable must have exactly one database client, owned by the application shell; the codebase is functional and contains no imperative loops; every distinct action is traced.
