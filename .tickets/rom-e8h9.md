---
id: rom-e8h9
status: closed
deps: []
links: []
created: 2026-08-11T15:01:38Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-qzc2
tags: [targets]
---

# Materialization converts between encodings

A device wanting CHD gets CHD; one wanting cue+bin gets that; one wanting a raw rom gets a raw rom, whatever the store holds. Virtualization cannot convert, so a virtual target asking for an encoding not held must fail clearly.

## Design

The staging tree is already where format conversion belongs — rom-9t39 built it for exactly this. Conversion is a step while the tree is built, keyed on (stored encoding, wanted encoding).

Virtual has no such seam: a symlink points at the blob as it is. Asking for an encoding not held is a typed failure naming target, system and encoding.

## Acceptance Criteria

- A materialized projection emits an encoding different from the stored one
- A virtual projection of an unheld encoding fails clearly, naming the conflict
- Conversion output is verified against its expected hash before it is delivered

## Notes

**2026-08-15T22:11:52Z**

Closed 2026-08-15 — deferred. These refine paths that already work; the build focus is moving to running RomServe as a server (RPC + watch folder + container + agent-driven matching). Reopen when the server surface is in place.
