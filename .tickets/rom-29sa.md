---
id: rom-29sa
status: closed
deps: []
links: []
created: 2026-08-11T04:26:10Z
type: bug
priority: 1
assignee: Shane Keulen
tags: [kernel]
---

# SystemSlug rejects real slugs containing a hyphen

SystemSlug is /^[a-z0-9]{2,20}$/, which rejects sg-1000, tg-cd and type-x. All three are real directories in the user's collection and standard EmulationStation names.

Found while wiring the import-source fallback in rom-cuah: the fallback reads a slug off the source directory, and three of them cannot be constructed.

## Acceptance Criteria

- sg-1000, tg-cd and type-x are valid SystemSlugs
- A slug still cannot contain a space, a slash, or uppercase
- Leading and trailing hyphens stay invalid

## Outcome — superseded by a closed set

The user's call: hardcode the systems rather than widen a pattern. `SystemSlug`
is now `Schema.Literals` over the 144 EmulationStation platform names, in
`packages/kernel/src/systems.ts`, with `systemNames` for display and
`systemAliases` folding another market's name for the same hardware onto one
canonical system — `megadrive` and `megadrivejp` are `genesis`, `sfc` and
`snesna` are `snes`, `tg16` is `pcengine`. `canonicalSystem(raw)` resolves any
spelling, case-insensitively, or returns null.

An open pattern let `""` and `Test System` through, which is how the importer
came to write an empty catalog without complaining.

Two consequences:

- `Schema.Record(SystemSlug, …)` became total, demanding all 144 keys. Layout
  overrides and collection weights are partial by nature, so those three maps
  take `Schema.optionalKey`. The key type stays closed, so a typo is still a
  compile error.
- `Layout.systemAliases` was typed `Record<SystemSlug, SystemSlug>` while
  `aliasFor` returns it as a folder name. It is `RelativePath` now.
