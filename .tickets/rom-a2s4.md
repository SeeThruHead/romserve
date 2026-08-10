---
id: rom-a2s4
status: closed
deps: [rom-kxlf, rom-kqty]
links: []
created: 2026-04-18T16:59:49Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-uj9o
tags: [core, catalog, effect]
---

# DatCatalog Effect Service

Effect Service that loads every DAT from packages/catalog/dats/ at startup and exposes a unified hash → {system, game, rom} lookup. Wraps parseDat (to be turned into a Service too) and DatIndex.fromMany. TDD: test loading a small fixture dir, test lookup hits and misses, test that one SHA1 from each bundled DAT resolves to the right system.

## Acceptance Criteria

- Service tag + Layer in packages/catalog/src/
- lookupBySha1(sha1): Option<DatMatch>
- lookupByCrc32, lookupByMd5 mirror it
- systems: ReadonlyArray<string>
- Layer loads from a configurable root dir (default: the packaged dats/)
