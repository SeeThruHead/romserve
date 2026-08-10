---
id: rom-v570
status: open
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

