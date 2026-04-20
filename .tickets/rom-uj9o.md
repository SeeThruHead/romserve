---
id: rom-uj9o
status: closed
deps: []
links: []
created: 2026-04-18T16:59:35Z
type: epic
priority: 1
assignee: Shane Keulen
---
# Dry-run import CLI

Walk a directory, hash every file, match against shipped DATs, print a plan table (imported filename → SHA1 → system/canonical name → planned CAS path). No DB writes, no CAS writes, no UI. Proves the import plumbing end-to-end.

