---
id: rom-cuah
status: open
deps: [rom-29sa]
links: []
created: 2026-08-11T04:06:53Z
type: bug
priority: 0
assignee: Shane Keulen
tags: [catalog]
---

# DAT header names are not SystemSlugs, so persistent import writes no roms rows

buildClassifier in apps/cli derives proposedSystem by decoding the DAT header name as a SystemSlug. Real DAT headers are named 'NEC - PC Engine - TurboGrafx-16', 'Nintendo - Super Nintendo Entertainment System', and so on. None of them is a lowercase slug, so the decode returns None, proposedSystem is null, and GameCatalog.writeUnmatched skips the roms row entirely.

Measured: importing /Volumes/sync/rp5-backup-roms/pcengine wrote 0 roms rows and 95 import_review rows. Every file was identified by the DAT — 94 of 95 matched — and every one of them landed in review instead of the catalog.

Consequence: the catalog is empty for the real library, so the Library is empty, so every collection resolves to nothing. The whole read path is untestable against real data. Only the test fixture works, because its DAT header was hand-written to say 'snes'.

## Design

A DAT file name or header needs mapping to a SystemSlug. The mapping is small, closed and belongs to the catalog: the packaged dats/ directory has about 100 files with stable names.

Options, roughly in order of cheapness:

- A table keyed by DAT filename ('NEC - PC Engine - TurboGrafx-16.dat' -> 'pcengine'), living beside the packaged dats.
- The same table keyed by header name.

Whichever is chosen, an unmapped DAT must be loud — a startup warning listing the DATs with no slug — rather than silently importing everything into review.

## Acceptance Criteria

- Importing a real system directory writes roms rows with the right SystemSlug
- A DAT with no mapping is reported, not silently dropped
- The mapping is data, not a switch statement
- An end-to-end projection over a real imported system produces files

## Rescoped after review with the user — 2026-08-11

The original framing said "a DAT file name or header needs mapping to a
SystemSlug". That is half of it, and the missing half is why the catalog comes
out empty rather than merely mis-slugged.

**The system has two sources, in order:**

1. **The DAT that identified the file.** A match tells us which DAT it came from,
   and a DAT corresponds to a system. This needs the mapping — the failure the
   ticket was originally about.
2. **The import source directory, as a fallback.** Anything no DAT knows about
   takes its slug from the folder it was imported from. The user's on-disk
   organisation already uses exactly these names (`pcengine/`, `snes/`, `psx/`),
   which is what makes this a fallback and not a guess.

**Today there is no fallback at all**, which is the actual bug: `writeUnmatched`
skips the `roms` row entirely when `proposedSystem` is null, so a file no DAT
knows about never enters the catalog. With a 69% match rate that silently
discards a third of the library even after the mapping lands.

Neither source changes where the system is _stored_: `roms.system`, keyed by
sha1, exactly as now. The CAS stays flat and knows nothing about systems.
