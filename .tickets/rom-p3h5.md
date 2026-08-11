---
id: rom-p3h5
status: closed
deps: [rom-29sa]
links: []
created: 2026-08-11T04:26:41Z
type: task
priority: 0
assignee: Shane Keulen
tags: [workflows]
---

# Import takes a system, and every scanned file enters the catalog

Two halves of the same hole:

- GameCatalog.writeUnmatched skips the roms row when proposedSystem is null, so a file no DAT knows about never enters the catalog at all. It lands in import_review and is otherwise invisible.
- Nothing supplies a system other than the DAT header, which never decodes.

Together these are why importing 95 pcengine files produced 0 roms rows.

The system belongs on the rom, keyed by sha1 — that is how anything is retrieved from a flat CAS. What is missing is a source for its value when the DAT cannot give one.

## Design

romserve import <dir> gains --system <slug>, defaulting to the basename of <dir>. The user's collection is organised by slug already, so the default is right almost always and the flag covers when it is not.

Order of precedence for a rom's system: the DAT that identified it (rom-cuah), then the imported system.

With a system always available, Unmatched stops being a reason to skip the row. import_review still records that identification failed — that is a different fact from 'we have no idea what this is'.

## Acceptance Criteria

- Every file scanned gets a roms row
- --system overrides, and its absence defaults to the directory name
- An unmatched file is still in import_review
- A directory whose name is not a valid slug fails at the argument, not halfway through the import

## Outcome

`romserve import <dir> [--system <slug>]`, defaulting to the basename of the
directory, resolved through `canonicalSystem` so `megadrive/` imports as
`genesis`. A name that is not a system fails at the argument with the list of
what to pass instead, before anything is hashed.

`Unmatched.proposedSystem` (nullable) became `Unmatched.system` (required), and
`writeUnmatched` no longer skips the row. Unmatched means no DAT recognised the
file — a fact about the DATs — not that we have no idea where it goes. The
`import_review` row still records the failed identification, which is a
different fact and keeps its own nullable `proposed_system`.

The DAT lookup still runs and now records `source:dat` as a tag when it hits.
It no longer decides the system.

### Verified against the real collection, shipped DATs, no edits

```
romserve import /Volumes/sync/rp5-backup-roms/pcengine
  → Imported … as pcengine
  → roms: 95     distinct system: pcengine     import_review: 95
```

95 files scanned, 95 rows. It was 0 before. A top-5 projection over it resolves
and renders real names.

Sizes still print as 0 B and titles still come from filenames — rom-kvn7 and
rom-8p8b.
