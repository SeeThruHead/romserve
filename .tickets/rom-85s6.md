---
id: rom-85s6
status: open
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
  FileHashes.sha1: string        -> Sha1
  FileHashes.crc32: string       -> Crc32
  FileHashes.md5: string         -> Md5   (three algorithms, mutually interchangeable today)
  FileHashes.size: number        -> ByteSize
  HasherError.path: string       -> AbsolutePath
  Hasher.hashFile(path: string)  -> AbsolutePath

cas/CasWriter.ts
  DELETE the local Sha1 declaration (duplicate of catalog's) — import from kernel
  CasVerifyError.expected: string -> Sha1
  CasVerifyError.actual: string   -> Sha1
  CasVerifyError.source: string   -> AbsolutePath
  CasIoError.path: string         -> AbsolutePath
  CasIoError.op: string           -> Schema.Literals(['mkdir','rename','copy','unlink','stat'])
  CasWriteInput.source: string    -> AbsolutePath
  CasWriteResult.path: string     -> AbsolutePath
  CasWriteItem.sourcePath: string -> AbsolutePath
  CasWriter.layer({storeRoot: string}) -> AbsolutePath

dat/parse.ts
  DatRom.crc32/md5/sha1: Schema.String -> Crc32/Md5/Sha1
  DatRom.size: Schema.Number           -> ByteSize
  DatParseError.reason: string         -> keep (free text)
  DatRom.name/DatGame.name/description, DatHeader.name/description -> keep (free text)
  DatHeader.version: Schema.String     -> consider a version type; low value, decide and record

dat/index.ts
  DatMatch.system: string -> SystemSlug

index.ts / events
  ContentAdded.hash: string   -> Sha1
  DomainEvent.type: string    -> branded EventType (or a closed union of known events)
  DomainEvent.timestamp: number -> EpochMillis brand

## Acceptance Criteria

- No bare string/number for a domain value in packages/core or packages/events
- core imports Sha1 from kernel and declares none of its own
- FileHashes cannot have its three hashes transposed without a compile error
- Full suite green

