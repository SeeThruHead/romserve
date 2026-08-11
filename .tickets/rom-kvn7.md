---
id: rom-kvn7
status: open
deps: []
links: []
created: 2026-08-11T04:01:32Z
type: bug
priority: 1
assignee: Shane Keulen
tags: [catalog]
---

# Imported roms all have size_bytes 0

GameCatalog.persistImport hardcodes sizeBytes: 0 for every rom, matched and unmatched alike. Nothing has noticed because nothing read the column until CatalogLibrary (rom-mc86) started projecting it into LibraryEntry.sizeBytes.

Consequence: the Fit operator — the size budget that decides what fits on a card — sees a 200k-entry library that weighs nothing, so it never excludes anything. A materialized projection would happily overrun the card.

## Design

The size is known at hash time: ImportFlow already stats nothing but reads every file. Either Hasher returns the byte count alongside the hashes, or ImportFlow stats the path it is about to hash. The first is one syscall cheaper and keeps the pairing atomic.

ImportOutcome then carries sizeBytes, and GameCatalog writes it.

## Acceptance Criteria

- A rom imported from a fixture has its real byte count in roms.size_bytes
- LibraryEntry.sizeBytes is that number
- A Fit operator over an imported library excludes what does not fit
