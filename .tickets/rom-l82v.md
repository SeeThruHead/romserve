---
id: rom-l82v
status: open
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
  Candidate.sha1: Schema.String        -> Sha1 (unbranded today despite being the CAS key)
  Candidate.gameId: NullOr(Number)     -> NullOr(GameId)
  Candidate.format: Schema.String      -> RomFormat
  Candidate.region: NullOr(String)     -> Region (brand; it renders into filenames)
  Candidate.sizeBytes: Schema.Number   -> ByteSize
  Candidate.rating*: NullOr(Number)    -> Rating
  Candidate.title -> keep (free text)

schema/collection.ts
  path: String.check(minLength)        -> AbsolutePath
  systemWeights: Record(String, Number) -> Record(SystemSlug, Weight)
  genreWeights: Record(String, Number)  -> Record(GenreTag, Weight)
  name -> keep (free text)

schema/layout.ts
  Sidecar.path: Schema.String          -> RelativePath
  LayoutRules.folderTemplate/filenameTemplate: Schema.String -> PathTemplate (brand + validate the {placeholder} syntax; an arbitrary string is not a template)
  LayoutRules.allowedFormats: Array(String) -> Array(RomFormat)
  LayoutRules.convertFrom: Record(String, NullOr(String)) -> Record(RomFormat, ConvertTarget)  (see the illegal-states ticket — null is a magic sentinel here)
  Layout.systemAliases: Record(SystemSlug, String) -> value is the folder's own slug; brand it
  rulesFor(layout, system: string) / aliasFor(layout, system: string) -> SystemSlug

schema/query.ts
  Rating filter min/max: NullOr(Number) -> NullOr(Rating)
  TopN.n: checked positive int          -> Count
  Fit.bytes: checked positive int       -> ByteSize

## Acceptance Criteria

- collections declares no primitive that kernel owns
- Candidate.sha1 is branded Sha1
- Templates are validated, not arbitrary strings
- Full suite green

