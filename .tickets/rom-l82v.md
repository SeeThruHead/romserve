---
id: rom-l82v
status: closed
deps: [rom-p314]
links: []
created: 2026-08-11T02:09:01Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [collections]
---

# Primitives: collections

## Design

schema/primitives.ts
SystemSlug and TagString are declared here UNBRANDED while catalog declares them branded. Delete both, import from kernel.
Seed: keep, move to kernel.

schema/candidate.ts
Candidate.sha1: Schema.String -> Sha1 (unbranded today despite being the CAS key)
Candidate.gameId: NullOr(Number) -> NullOr(GameId)
Candidate.format: Schema.String -> RomFormat
Candidate.region: NullOr(String) -> Region (brand; it renders into filenames)
Candidate.sizeBytes: Schema.Number -> ByteSize
Candidate.rating*: NullOr(Number) -> Rating
Candidate.title -> keep (free text)

schema/collection.ts
path: String.check(minLength) -> AbsolutePath
systemWeights: Record(String, Number) -> Record(SystemSlug, Weight)
genreWeights: Record(String, Number) -> Record(GenreTag, Weight)
name -> keep (free text)

schema/layout.ts
Sidecar.path: Schema.String -> RelativePath
LayoutRules.folderTemplate/filenameTemplate: Schema.String -> PathTemplate (brand + validate the {placeholder} syntax; an arbitrary string is not a template)
LayoutRules.allowedFormats: Array(String) -> Array(RomFormat)
LayoutRules.convertFrom: Record(String, NullOr(String)) -> Record(RomFormat, ConvertTarget) (see the illegal-states ticket — null is a magic sentinel here)
Layout.systemAliases: Record(SystemSlug, String) -> value is the folder's own slug; brand it
rulesFor(layout, system: string) / aliasFor(layout, system: string) -> SystemSlug

schema/query.ts
Rating filter min/max: NullOr(Number) -> NullOr(Rating)
TopN.n: checked positive int -> Count
Fit.bytes: checked positive int -> ByteSize

## Acceptance Criteria

- collections declares no primitive that kernel owns
- Candidate.sha1 is branded Sha1
- Templates are validated, not arbitrary strings
- Full suite green

## Findings

- **`Candidate.gameId` was never read** — not by the engine, not by the
  orchestrator. It was dead weight, and the only reason catalog's `GameId` had
  been pulled into the shared kernel. Removing the field let `GameId` go back to
  catalog, which owns game identity; collections has no business knowing it.
- **`Candidate.format` is nullable.** A ROM whose path has no extension has no
  format, so `planProjection` now treats a formatless candidate as
  `format-not-allowed` instead of pretending an empty string is a format.
- **Record keys stay branded.** They were briefly unbranded for object-literal
  ergonomics, which was wrong: a system slug used as a key is still a system
  slug. Literals use computed keys — `{ [SystemSlug.make("pcenginecd")]: … }` —
  so the brand survives.
- **Deliberately-invalid test fixtures must bypass the brand**, not construct
  through it. `Sha1.make("not-a-sha1")` throws at construction, which defeats a
  test asserting the repository rejects it; those use `as unknown as Sha1`.
