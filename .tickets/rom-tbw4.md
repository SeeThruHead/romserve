---
id: rom-tbw4
status: closed
deps: [rom-d1zf, rom-a2s4]
links: []
created: 2026-04-18T17:00:00Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-uj9o
tags: [cli]
---
# Dry-run Importer CLI

A tiny CLI command: romserve import --dry-run <dir>. Walks the directory recursively, hashes each file via Hasher, looks up in DatCatalog, prints a table: imported filename | sha1 | matched system | dat-canonical name | planned CAS path (store/ab/abcdef...). UNKNOWN for misses. No writes anywhere.

## Acceptance Criteria

- bin/romserve or apps/cli entrypoint with one subcommand
- Runs against a real folder of mixed matched/unmatched files
- Clear visible output

