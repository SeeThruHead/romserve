---
id: rom-mc86
status: closed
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

## Outcome

`CatalogLibrary.layer` in `packages/workflows`, one query over `roms` LEFT JOIN
`games` LEFT JOIN `rom_tags`, grouped by sha1, decoded into `LibraryEntry`.

**Where region comes from.** There is no region column. It is read off a
`region:`-prefixed tag when one exists, and is null otherwise — which today is
always, because no import writes tags yet. A collection filtering on region will
silently match nothing until the DAT importer starts tagging. That is the kind of
thing that becomes load-bearing quietly, hence this paragraph.

**Where title comes from.** `roms.display_name_override`, else `games.title`,
else the filename without its extension. Nothing writes `games` rows yet either,
so today every title is a filename.

**Favourited and status are false and null, not read.** `packages/library` owns
them and has no table at all, so there is nothing to left-join. A rom with no
library row is unfavourited with no status, which means the absent table and the
empty table give the same answer — the migration can land later without changing
this code.

**Tags are joined with NUL**, since SQLite has no array type and a tag may
contain any other separator.

**The port declares no error channel**, so a SQL failure is `Effect.orDie`: a
broken catalog is a defect, not a query result.

**Found while writing this: every imported rom has `size_bytes` 0** —
`GameCatalog.persistImport` hardcodes it. Nothing had read the column before, so
nothing noticed. It makes the `Fit` size budget a no-op. Filed as rom-kvn7.

Four integration tests import the fixture directory through the real
`ImportFlow`, CAS and SQLite, then read the library and resolve a collection
against it end to end.
