---
id: rom-mc86
status: open
deps: [rom-ggkt]
links: []
created: 2026-08-11T03:25:21Z
type: task
priority: 1
assignee: Shane Keulen
tags: [workflows]
---
# Library implementation backed by the catalog

The query engine has never seen a real ROM. The Library port has only a test helper, so nothing downstream — queries, previews, projections — can run against real data.

## Design

Implement the Library port from catalog data, in packages/workflows (it bridges two modules, which only an orchestrator may do).

One query over roms joined to games and rom_tags, producing LibraryEntry: sha1, system, title, format, region, sizeBytes, ratings, tags, favorited, status. Favorited and status come from user_library, which packages/library owns and which is currently an empty table — read it if present, default to null/false rather than failing.

Load once and hand the whole set over. VISION §2: 200k rows of (sha1, title, system, size) is roughly 40MB; per-game queries are the wrong shape.

Region is not in the schema today. Derive it from region: tags if present, else null — and record that decision, because it is the kind of thing that quietly becomes load-bearing.

## Acceptance Criteria

- A Library layer built from a real SQLite catalog
- An integration test that imports a small fixture directory and then resolves a collection against it end to end
- Games with no library row still appear, unfavourited and with no status
- Ticket records where region comes from

