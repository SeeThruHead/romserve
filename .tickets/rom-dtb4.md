---
id: rom-dtb4
status: open
deps: []
links: []
created: 2026-08-11T03:25:21Z
type: task
priority: 2
assignee: Shane Keulen
tags: [core]
---
# DatName branded type

DatMatch.datName is the title of a published DAT ('Nintendo - Super Nintendo Entertainment System'). It is typed string out of laziness — it is the identity of a DAT file, not prose.

## Design

Brand it. It is not free text like a game title: it names a published artefact and is compared for equality. Lives in core with the DAT types, not kernel — one module uses it.

## Acceptance Criteria

- DatName is branded and used by DatMatch and the DAT header
- A game title stays a plain string; the ticket records the distinction

