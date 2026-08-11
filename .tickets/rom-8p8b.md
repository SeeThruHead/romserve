---
id: rom-8p8b
status: open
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
