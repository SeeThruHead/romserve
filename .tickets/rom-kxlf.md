---
id: rom-kxlf
status: closed
deps: []
links: []
created: 2026-04-18T16:59:54Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-uj9o
tags: [core, effect]
---

# DatParser Effect Service

Wrap the existing parseDat function as an Effect Service so it's swappable via the DI graph (per Effect-first policy). Also rewrite the internal DatFile/DatGame/DatRom types as Effect Schema. Existing tests should keep passing.

## Acceptance Criteria

- parseDat becomes parse(xml): Effect<DatFile, ParseError>
- DatFile/DatGame/DatRom are Schema types, not hand-rolled TS
- parse.test.ts still passes
- index.test.ts still passes
