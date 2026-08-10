---
id: rom-zktq
status: open
deps: [rom-fnvq]
links: []
created: 2026-08-09T20:18:13Z
type: task
priority: 4
assignee: Shane Keulen
parent: rom-3af4
tags: [saves]
---
# SaveSync: fast-forward, branch, checkout

> **OUT OF CURRENT SCOPE.** Build focus is ROM delivery only (VISION §16). The design here is settled and stays; no code until projection is done.


The sync protocol semantics over the DAG. VISION §3.6 sync semantics table.

## Design

Three cases, decided structurally rather than by heuristic:

  upload parent == device head            -> fast-forward, no conflict, nothing to ask
  parent is an ancestor but not the head  -> branch, keep both, surface in UI
  device pulls a different branch tip     -> checkout, that tip becomes the device head

The A -> B, A -> C case must resolve itself with no user prompt at sync time: both devices pulled A, both wrote, both push with parent A, two children of one parent is a branch by construction. Divergence is DETECTED, not inferred, and neither side is discarded. Reconciliation is deferred indefinitely — branches may sit unmerged forever at no cost.

There is NO merge operation. Save files are opaque binaries; there is no three-way merge of a .srm. Branch, checkout, abandon are the only verbs. Do not add a merge stub 'for later'.

Pull lays down the tip of the device's current branch, materialized as real files, named in lockstep with the ROM (VISION §3.3).

## Acceptance Criteria

- Fast-forward case produces no branch and no prompt
- Two devices from a common parent produce exactly two children and one branch record
- Checkout moves a device head without mutating any save row
- Pull writes real files, never symlinks
- Slot renumbering on delivery is optional and does not alter graph identity
- No merge API exists

