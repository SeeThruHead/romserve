---
id: rom-5pf8
status: closed
deps: []
links: []
created: 2026-08-09T20:16:15Z
type: epic
priority: 1
assignee: Shane Keulen
tags: [targets]
---

# Targets: collection projection (virtual + materialized)

Deliver Smart Collection results to a folder, in either materialization mode, behind one interface. VISION §2 (Materialization, not transport), §10. Covers the ProjectionWriter service, both layers, target profile schema, and the SyncTargetFlow orchestrator.

## Closing — 2026-08-11

Eight of nine children closed. What the epic set out to deliver exists and is
proven against the real collection.

- **`ProjectionWriter`, one interface, two layers.** `SymlinkProjection` and
  `RsyncProjection` are chosen by the collection's `materialization` at Layer
  construction; nothing downstream branches on it.
- **Proven both ways on real files** (rom-zwai): one query over three systems,
  36 entries. Virtual left 36 symlinks into the CAS and no regular files;
  materialized left 36 real files and no symlinks. Same query, same body, only
  the Layer differed.
- **The orchestrator exists** as `projectCollection` / `previewCollection`. It is
  not called `SyncTargetFlow` because "sync" left the ubiquitous language — the
  operation is projecting a collection, and there is no separate sync step.

**The "target profile schema" dissolved rather than shipped**, and that was the
right outcome. A target's identity is the collection: its `path`, its `layout`,
its `materialization`. There is no second entity describing a device, because
there are no devices in this system — a card is a folder someone plugs in. Adding
a profile table would have been a place for the same three fields to disagree
with themselves.

**rom-v570 stays open and is not a blocker**: seed collections are data for the
user's own fleet, not code this epic owes. Nothing in the code branches on them.
