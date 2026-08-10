---
id: rom-fnvq
status: open
deps: [rom-npkm]
links: []
created: 2026-08-09T20:18:13Z
type: task
priority: 4
assignee: Shane Keulen
parent: rom-3af4
tags: [saves]
---
# SaveStore service: append + ancestry

> **OUT OF CURRENT SCOPE.** Build focus is ROM delivery only (VISION §16). The design here is settled and stays; no code until projection is done.


Service over the save DAG. Append-only writes, graph reads. packages/saves is currently a stub.

## Design

Saves share the one CAS with ROMs — a save blob is hashed and stored exactly like a ROM blob; the saves table is what makes it a save. Byte-identical re-uploads dedup for free and must NOT create a new row if the parent is unchanged (that is a no-op sync, not a new version).

Methods: record(upload) -> Save, history(gameId, slot), branches(gameId, slot), tip(branchId), ancestors(saveId), descendants(saveId).

CRITICAL invariant to enforce in this service: saves are never symlinked into the CAS on delivery. A symlink would let the emulator write through and mutate a content-addressed blob in place, breaking the store's core invariant. Saves are always materialized real files, re-hashed on upload. Assert it here so no future delivery code can violate it.

## Acceptance Criteria

- record() hashes into CAS, inserts a saves row with parent from device_heads, advances the head
- Byte-identical upload with unchanged parent is a no-op, no new row
- Byte-identical upload from a DIFFERENT branch does create a row (same blob, different lineage)
- history/branches/ancestors/descendants correct on a hand-built fixture graph
- Nothing in this package can produce a symlink for a save

