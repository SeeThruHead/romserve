---
id: rom-hl2q
status: in_progress
deps: [rom-i8jg]
links: []
created: 2026-08-15T22:13:05Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [server, import]
---

# Watch folder: drop roms in, they import themselves

The reason the server exists. A watched directory on the NAS: anything that lands there is hashed into the CAS, matched against DATs, deduped, and any smart collection whose result changed is refreshed — with no human action.

Target usage is literally dragging a folder of roms onto an Unraid share over SMB and watching the traces.

## Design

Reuse ImportFlow.importDirectory verbatim. This ticket is the trigger and the safety around it, not a second import path.

The hard part is knowing when a file is finished. An SMB copy of a 7GB PSP iso appears immediately and grows for minutes; hashing it on create yields a hash of a partial file that then goes in the CAS as a real blob. Do not hash on the create event. Wait for size and mtime to be stable across a debounce window, and prefer processing a directory once it settles over reacting per file.

Import is already crash-safe in the right direction: the CAS write happens before the catalog transaction, so a failed run leaves an idempotent orphan blob rather than a row pointing at nothing (see the closed rom-osv0). That ordering stays. Re-importing the same bytes is a no-op by construction because the CAS is content-addressed.

After a batch settles, refresh only the collections whose query could have matched what arrived, rather than re-resolving every collection.

Unmatched files behave exactly as they do today: hashed into the CAS under their own SHA1, a review queue entry created, no rom row until confirmed. Romhacks never matching a DAT is the expected case, not a failure — do not log it as one.

## Acceptance Criteria

- A file still being copied is not imported until it stops changing
- Importing the same file twice creates one blob and one row
- A batch of mixed matched/unmatched files produces rom rows for the matched and review entries for the rest
- Smart collections affected by an import are refreshed; unaffected ones are not re-resolved
- The watcher survives the directory being deleted and recreated, and a server restart mid-batch
- Every batch is one trace, with a span per file

## Notes

**2026-08-15T23:17:06Z**

WatchFolder service and tests implemented; Bun workflow tests pass (50). Root typecheck/lint/format pass. Platform watcher integration, affected collection refresh, and server wiring remain incomplete.

**2026-08-16T00:06:47Z**

Server polling watcher is wired with stable-file debounce, atomic persisted fingerprints, restart scan, and 50 workflow tests plus server platform tests green. Affected collection refresh and DAT classifier integration remain to verify.
