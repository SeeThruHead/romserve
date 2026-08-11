---
id: rom-zwai
status: open
deps: [rom-cuah, rom-8p8b, rom-kvn7, rom-p3h5, rom-22u0]
links: []
created: 2026-08-11T04:26:30Z
type: task
priority: 0
assignee: Shane Keulen
tags: [cli]
---

# Prove the whole chain against real files and the shipped DATs

Every demonstration so far has been either a two-file fixture or a DAT with its header hand-edited. Nothing has been shown working against the real collection with the catalog we actually ship. Until that happens the slice is not delivered.

This is the acceptance ticket for rom-cuah, rom-29sa, rom-kvn7, rom-22u0 and rom-vjxu: it is done when they are, and it is what proves it.

## Design

Import several real systems from /Volumes/sync/rp5-backup-roms into a scratch store and database under /private/tmp, using the bundled dats/ directory with no edits. Nothing written to the NAS, nothing in ~/.romserve.

Pick systems that fit the disk: pcengine (37MB), mastersystem (25MB), gb (111MB), nes (197MB). nes is deliberate — it is the system that matches at 1.1% today, so it exercises the fallback path as well as the DAT path.

Then build a real collection over them and project it, virtual and materialized.

## Acceptance Criteria

- Every scanned file has a roms row with the right system, whether or not a DAT knew it
- Titles come from the DATs where the DATs know them
- A dry run prints real sizes and real canonical names
- A materialized projection puts real bytes under those names on a scratch target
- A rerun writes nothing; narrowing the query removes files
- Numbers recorded in the ticket: per system, files scanned, rows written, titles from DAT vs filename
