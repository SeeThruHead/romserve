---
id: rom-pohn
status: closed
deps: []
links: []
created: 2026-08-11T15:01:38Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-qzc2
tags: [core]
---

# Import a zipped rom and store it by preference

Zip is the ordinary compressed encoding for carts and the case most users will hit. A zipped and an unzipped copy of one game must land as one store entry.

## Design

Identify by hashing the zip member, not the archive: the archive hash changes with compression level and timestamps, the member's does not.

Whether the stored blob ends up raw or zipped is the user's preference; with no preference setting yet, store what arrived and record its encoding.

## Acceptance Criteria

- A zipped rom is identified from its member hash
- Importing zipped and unzipped copies of one game leaves one store entry
- A multi-member archive is reported rather than guessed at

## Outcome

`readContainer` in `packages/core/src/container/` reads a file as a zip and
returns one of three things: `Raw`, `Archive` with the member's digests, or
`Ambiguous` with the member names when an archive holds more than one file.

**Identity comes from the member, never the archive.** A zip's own hash moves
with compression level and timestamps — the same rom zipped at `-0` and `-9`
gives two different archive hashes and one member hash. Proven by a test that
reads both and asserts they agree.

**No new dependency.** `node:zlib` has `inflateRawSync`, which is all a zip
member needs, so the reader is a central-directory walk in ~110 lines. The
fixtures are made by the system `zip`, so it is checked against another
implementation rather than against its own output.

**The container reading moved to `ImportFlow`, not the classifier.** The
classifier is a pure function of what it is given, and reading the file inside it
broke every test that passes a path which does not exist. `HashedFile` carries
the reading.

**One game, one blob, within an import.** The catalog keeps one rom row, so
writing both encodings left the store holding bytes nothing referenced — the
first run produced 1 row and 2 blobs. `ImportFlow` now keeps the first outcome
per canonical identity before the CAS write. Across separate imports the orphan
remains, deliberately: the CAS-before-DB order is what makes a crashed import
safe to retry. Filed as a sweep instead.

### Verified with a real rom

`Ordyne (USA).pce` from the pcengine set, plus a `-9` zip of it:

```
both in one import   rows 1   blobs 1   encoding raw
the zip alone        blob 14e0649563   canonical 06880cfeaf   encoding zip
                     identified by the DAT as "Ordyne (USA)"
```

The zip's blob hash is the archive; its canonical hash is the member, and that is
what the DAT matched.
