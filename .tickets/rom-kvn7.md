---
id: rom-kvn7
status: closed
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

## Outcome

`FileHashes` gained `sizeBytes`, counted in the hashing stream — it already
reads every byte, so the count is free and there is no separate stat that could
disagree with what was hashed. `ImportOutcome` carries it, `GameCatalog` writes
it, and the hardcoded `sizeBytes: 0` is gone.

### Verified against the real collection

95 real pcengine roms, imported with the shipped DATs:

```
count 95   total 38,798,195 bytes   min 883   max 1,048,576
du -sk on the source directory: 37,908 KB
```

The dry run that printed `0 B` for a 3.9MB collection now prints `2.1 MiB` for
its top five.

Fit is still untested against a real budget — that is rom-qjc3's job — but it
now has real numbers to work with instead of zeroes.
