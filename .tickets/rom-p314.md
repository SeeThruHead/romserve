---
id: rom-p314
status: open
deps: []
links: []
created: 2026-08-11T02:08:20Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-g93m
tags: [kernel]
---
# packages/kernel: shared branded primitives

BLOCKER for every other primitive-obsession ticket. Domains may not import each other, so branded vocabulary has nowhere to live and has been copy-pasted instead.

## Design

Three concepts are currently declared more than once, and one pair disagrees:

1. Sha1 — declared IDENTICALLY TWICE: packages/catalog/src/schema/primitives.ts and packages/core/src/cas/CasWriter.ts. Same regex, same brand name, two incompatible nominal types.
2. SystemSlug — declared twice with DIFFERENT SEMANTICS: catalog has Schema.Literals(['nes','snes','gb','gbc','gba','genesis']) (closed enum), collections has Schema.String.check(pattern) (open, unbranded). core/dat/index.ts uses a third form: plain string. So the same field is a closed enum in one package, an open pattern in another, and untyped in a third.
3. TagString — declared twice: catalog branded, collections unbranded.
4. The SHA1 regex /^[a-f0-9]{40}$/ literally appears in three files (catalog primitives, core CasWriter, targets projection).

Create packages/kernel containing ONLY branded primitive Schemas — no services, no IO, no domain logic, so it cannot rot into a junk drawer:

  Sha1, Crc32, Md5 (distinct brands — see below)
  SystemSlug (decide: open brand or closed enum; closed contradicts VISION's 'no capability registry', so open + branded)
  TagString, TagOrigin
  AbsolutePath, RelativePath (a store root must not be passable as a link name)
  ByteSize, Count, Seed, Rating, Year
  RomFormat (file extension / container)
  Iso8601 (discoveredAt is currently a bare string)

Sha1/Crc32/Md5 being distinct is the point: core/hasher currently returns all three as plain string, in the one place where mixing them silently corrupts the CAS.

kernel is not a domain, so eslint-plugin-boundaries permits everything to depend on it — add it to the element list explicitly so that stays deliberate rather than accidental.

## Acceptance Criteria

- packages/kernel exists, Schemas only, no runtime dependencies beyond effect
- Sha1 has exactly one definition; the regex appears in exactly one file
- SystemSlug has exactly one definition
- TagString has exactly one definition
- Passing a Crc32 where a Sha1 is expected is a compile error
- Passing an AbsolutePath where a RelativePath is expected is a compile error
- kernel added to eslint.config.ts boundaries elements
- core, catalog, collections, targets, workflows all depend on it

