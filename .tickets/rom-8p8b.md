---
id: rom-8p8b
status: closed
deps: [rom-29sa]
links: []
created: 2026-08-11T04:26:30Z
type: task
priority: 0
assignee: Shane Keulen
tags: [catalog]
---

# A matched rom keeps the DAT's canonical title

Nothing writes a games row, and Matched carries no title, so every projection is named from the source filename. The DAT is consulted, matched, and then its answer is thrown away.

That is the whole point of having DATs. 'Blazing Lazers (USA)' should come from No-Intro, not from whatever the file happened to be called — and it is the difference between a projection that looks curated and one that mirrors the user's existing folder.

Measured: after importing 95 pcengine files, every LibraryEntry title was a filename.

## Design

Matched already carries a gameId that points at nothing. Either:

- write a games row from the DatGame at import (title, system), so gameId resolves; or
- carry the canonical name on the rom as display_name_override and leave games for later metadata.

The first is the honest one — a game is a game, roms hang off it, and CatalogLibrary already prefers games.title. It also gives the multi-disc case somewhere to live later.

Titles come from DatGame.name, which is the No-Intro canonical name including its region and language parentheticals. Strip nothing: the layout templates decide presentation.

## Acceptance Criteria

- Importing a directory the DATs know writes games rows
- LibraryEntry.title is the DAT's canonical name, not the filename
- A file no DAT knows still gets a title from its filename
- Verified against real files with the bundled DATs, not a fixture

## Outcome

`Matched` now carries `canonicalName` — what the DAT publishes — and
`GameCatalog` writes it to `roms.display_name_override`, which
`CatalogLibrary` already preferred over the filename.

**No games row, and `Matched` lost its `gameId`.** Being identified by a DAT and
being linked to a game are different facts. The first is what a hash lookup
answers; the second needs game-level metadata — year, ratings, multi-disc
grouping — that nothing produces yet. `Matched` used to carry a `gameId` that
pointed at a row which was never written, so the catalog's own invariant
("exactly one of game_id set, review row") was measuring a fiction. That
invariant now keys on the canonical name, which is the fact we actually have.

Games rows come when there is game-level metadata to hang on them. A game row
whose only content is a title copied from the rom earns nothing.

A file no DAT knows keeps its filename as its title and still goes to review.

### Verified against the real collection

554 real Game Boy roms, shipped DATs, no edits:

```
roms 554   with a DAT title 551   import_review 3
```

A top-6 projection renders No-Intro names — `Joshua & the Battle of Jericho
(USA)`, `Mick & Mack as the Global Gladiators (USA) (Proto)` — and materializes
6 real files, 672 KiB.
