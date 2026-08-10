---
id: rom-3af4
status: open
deps: []
links: []
created: 2026-08-09T20:16:15Z
type: epic
priority: 4
assignee: Shane Keulen
tags: [saves]
---
# Saves: version DAG with branching

> **OUT OF CURRENT SCOPE.** Build focus is ROM delivery only (VISION §16). The design here is settled and stays; no code until projection is done.


Rework saves from an append-only log with recency-wins into a parent-pointer DAG. VISION §3.6. Branch detection is structural, parentage comes from device_heads, and there is never a merge.

