---
id: rom-kqty
status: closed
deps: []
links: []
created: 2026-04-18T17:06:53Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-uj9o
tags: [core]
---
# ClrMamePro DAT parser

The libretro-database bundle in packages/catalog/dats/ is all ClrMamePro format, not Logiqx XML. Need a parser for it that produces the same DatFile schema as parseDat. TDD: fixture a small CMP DAT, assert header + games parse to the same shape as the Logiqx parser.

## Acceptance Criteria

- parseCmpDat(text): DatFile (mirrors parseDat)
- Exposed via DatParser service with auto-detection (or separate service, TBD)
- Handles nested parens, quoted strings with spaces, unquoted tokens
- Tests over shipped CMP DATs

