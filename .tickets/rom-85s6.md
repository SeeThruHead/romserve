---
id: rom-85s6
status: closed
deps: [rom-p314]
links: []
created: 2026-08-11T02:08:40Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [core]
---

# Primitives: core (hasher, cas, dat, events)

## Design

Every violation in packages/core and packages/events:

hasher/hasher.ts
FileHashes.sha1: string -> Sha1
FileHashes.crc32: string -> Crc32
FileHashes.md5: string -> Md5 (three algorithms, mutually interchangeable today)
FileHashes.size: number -> ByteSize
HasherError.path: string -> AbsolutePath
Hasher.hashFile(path: string) -> AbsolutePath

cas/CasWriter.ts
DELETE the local Sha1 declaration (duplicate of catalog's) — import from kernel
CasVerifyError.expected: string -> Sha1
CasVerifyError.actual: string -> Sha1
CasVerifyError.source: string -> AbsolutePath
CasIoError.path: string -> AbsolutePath
CasIoError.op: string -> Schema.Literals(['mkdir','rename','copy','unlink','stat'])
CasWriteInput.source: string -> AbsolutePath
CasWriteResult.path: string -> AbsolutePath
CasWriteItem.sourcePath: string -> AbsolutePath
CasWriter.layer({storeRoot: string}) -> AbsolutePath

dat/parse.ts
DatRom.crc32/md5/sha1: Schema.String -> Crc32/Md5/Sha1
DatRom.size: Schema.Number -> ByteSize
DatParseError.reason: string -> keep (free text)
DatRom.name/DatGame.name/description, DatHeader.name/description -> keep (free text)
DatHeader.version: Schema.String -> consider a version type; low value, decide and record

dat/index.ts
DatMatch.system: string -> SystemSlug

index.ts / events
ContentAdded.hash: string -> Sha1
DomainEvent.type: string -> branded EventType (or a closed union of known events)
DomainEvent.timestamp: number -> EpochMillis brand

## Acceptance Criteria

- No bare string/number for a domain value in packages/core or packages/events
- core imports Sha1 from kernel and declares none of its own
- FileHashes cannot have its three hashes transposed without a compile error
- Full suite green

## Two real bugs found by branding

- **DAT ROMs with no hash were indexed under the empty string.** `parseRom` did
  `sha1: raw["@_sha1"] ?? ""`, so a ROM lacking a SHA1 got `""`. `Atari - ST.dat`
  has 404 ROM entries and only 306 SHA1s — roughly a quarter were indexed under
  `""`, meaning any lookup of an empty hash would match an arbitrary game. The
  hashes are now `NullOr` and unhashed ROMs are excluded from the index. An
  empty-string hash is no longer representable.
- **`DatMatch.system` was the DAT header name, not a system.** It carried
  `dat.header.name` — a human title like "Nintendo - Super Nintendo Entertainment
  System" — into a field consumed where a `SystemSlug` was expected. The CLI
  already hedged by decoding it with a null fallback, which was the tell. Renamed
  to `datName` and typed as free text; mapping a DAT name to a `SystemSlug` is a
  real piece of work that does not exist yet, and the type now says so instead of
  pretending.

## Behaviour change

Hashes are canonicalised to lowercase at parse. DAT files carry uppercase hex;
the kernel's `Sha1` accepts lowercase only, on the grounds that uppercasing a
SHA1 does not produce the same SHA1. Test expectations updated to the canonical
form, including a property-test generator that was producing uppercase.
