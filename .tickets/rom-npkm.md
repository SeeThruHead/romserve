---
id: rom-npkm
status: open
deps: []
links: []
created: 2026-08-09T20:18:13Z
type: task
priority: 4
assignee: Shane Keulen
parent: rom-3af4
tags: [saves]
---
# Saves schema: parent_id DAG + device_heads

> **OUT OF CURRENT SCOPE.** Build focus is ROM delivery only (VISION §16). The design here is settled and stays; no code until projection is done.


Migrate saves from an append-only log to a parent-pointer DAG, and add the device_heads table that makes parentage knowable. VISION §3.6, §9.

## Design

saves gains parent_id (nullable, self-reference; null = root of a line) and branch_name (user-facing label, auto-seeded from device name).

New table device_heads(device_id, game_id, slot, save_id, synced_at) — what each device is currently holding. This is the whole trick: an emulator writes a .srm with no lineage metadata, but RomServe knows what it laid down on each device at last sync, so the parent of the next upload is that device's head. No timestamp guessing, no reliance on auto-save ordering.

Rows are still never updated or deleted. Recency is demoted to a display default and must not appear in any resolution logic.

Ancestry queries need a recursive CTE; index on parent_id.

## Acceptance Criteria

- Migration adds parent_id + branch_name to saves and creates device_heads
- Ancestry query: given a save, walk to root; given a save, list descendants
- Branch detection query: rows sharing a parent_id
- Tip query: leaves of a given game+slot subgraph
- Existing rows migrate with parent_id null (each becomes a root — acceptable, no history to reconstruct)

