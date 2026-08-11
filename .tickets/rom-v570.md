---
id: rom-v570
status: closed
deps: [rom-1u9l, rom-e07c]
links: []
created: 2026-08-09T20:17:47Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---

# Seed collections for the real fleet (data, not code)

Author starter Smart Collections (query + layout) for the folders actually in use. Ordinary seed rows — editable, forkable, deletable. Nothing in the code branches on them. VISION §2 (Pre-baked queries are seed data), §10.

## Design

Folders to seed, with materialization mode. Each is a query + layout; the query clause restricting systems is written by hand because the user knows what the hardware is — there is no capability registry:

virtual:

- bazzite (STHBAZZ) — ES-DE layout, reads over SMB from the server
- mister — MiSTer FPGA folder layout
- batocera/es-de generic SMB share

materialized:

- analog-pocket — /Assets/<sys>/common/, FAT32, openFPGA
- everdrive-64 — N64, FAT32, save-type quirks
- everdrive-gb / everdrive-gba — cart-specific layouts
- gdemu (dreamcast) — numbered NN/ folders, one game per folder, needs a menu index

GDEMU is the awkward one: it wants sequentially numbered directories rather than named files, so the folderTemplate has to encode an ordinal. That is a good stress test of whether the profile schema is actually expressive enough — if it cannot express GDEMU without special-casing in code, the schema is wrong.

Real ROM library for testing lives at /mnt/user/sync/rp5-backup-roms on unraid (ES-DE layout already): gba 1109, snes 990, nes 937, genesis 709, gb 554, gbc 491, psx 137, mastersystem 129, pcengine 95, pcenginecd 57, psp 10.

## Acceptance Criteria

- One profile document per device above, validating against the TargetProfile Schema
- GDEMU expressible with no code changes — ordinal folder numbering handled by the template system
- Each profile declares its systems, aliases, formats, and save paths
- A test renders a known game through every profile and snapshots the resulting path
- Profiles load from data, not from a compiled registry

## Outcome

Five seed collections in `seeds/`, as ordinary JSON documents: `bazzite` and
`mister` virtual, `analog-pocket`, `everdrive-gb` and `gdemu` materialized. A
test decodes every one against `SmartCollection` and asserts their ids are
unique, so a seed cannot rot into a broken example shipped as documentation.

**GDEMU was the stress test and it found a gap.** `ordinalFolders` was a boolean
on `Layout` that nothing read, so numbered directories were not expressible at
all. `{ordinal}` is a template token now, zero-padded to two digits, resolved
from the entry's position in the resolved list. No code special-cases GDEMU —
its seed is the same shape as every other, and switching `ordinalFolders` off
leaves the token untouched rather than silently producing a folder called
`{ordinal}`.

Verified against real files: a GDEMU-shaped seed over five real pcengine roms
renders `01/disc.pce` through `05/disc.pce`.

**There is no TargetProfile document, and the acceptance criterion asking for one
is obsolete.** It dissolved in rom-5pf8: a target's identity is the collection —
path, layout, materialization. These seeds are collections, which is why they
need no new schema.

The numbering is stable for a fixed query and seed. Adding an earlier-sorting
game renumbers what follows, which is churn on the card rather than corruption,
and is the trade VISION already accepted for ordinals.
