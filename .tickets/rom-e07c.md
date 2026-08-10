---
id: rom-e07c
status: closed
deps: [rom-1u9l, rom-28i3]
links: []
created: 2026-08-09T20:17:31Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-5pf8
tags: [targets]
---

# renderSpecs: filename templating + collision detection

Turn a resolved game list plus a collection's LAYOUT into the LinkSpec[] the writer consumes. The seam between selection and delivery: query answers which games, layout answers what bytes go where.

## Design

Renders folderTemplate and filenameTemplate with {title}, {region}, {ext}, {slot}. Applies systemAliases. Applies allowedFormats/convertFrom to decide what actually ships (convertFrom null = skip the game entirely for this target).

Filenames are per-target and never DAT-derived (VISION §3.3). No-Intro internal labels are matching plumbing and must not leak into output paths.

Sanitize per target: characters legal on ext4 are not legal on FAT32, which is what every SD card in the fleet is. Colons, question marks, trailing dots, and reserved names must be handled per-profile, not globally.

Collision detection lives here rather than in the writer if it can be done at render time — two games rendering to one name is a data problem, not an IO problem.

## Acceptance Criteria

- Template placeholders render correctly, missing metadata degrades gracefully
- systemAliases map canonical -> device slug
- convertFrom null skips the game; a declared conversion marks the spec for CopyProjection
- FAT32-illegal characters sanitized when the profile requires it
- Collisions detected and surfaced with both offending games named
- Pure function, no IO — fully unit testable

## Decisions taken during implementation

- **Lives in `packages/workflows`, not `targets`.** It bridges a `Layout`
  (collections) and a `LinkSpec` (targets), and domains may not import each
  other — only orchestrators may touch both.
- **`Candidate` gained `format` and `region`** so a layout can render `{ext}`
  and `{region}` without the renderer reaching into the catalog.
- **Sanitising applies to substituted values, not the assembled path.** Stripping
  trailing dots from the finished filename left `Mr. Do..sfc` intact, because the
  extension had already been appended. Sanitising `{title}` before substitution
  fixes it and is what a user would expect.
- **Spaces and hyphens are left alone** — both are legal on FAT32; only
  `< > : " / \ | ? *` are replaced, plus trailing dots and reserved device names.
- **Collisions are reported here *and* in the writer.** Render-time detection can
  name the offending game titles, which the writer cannot (it only has hashes),
  but the writer keeps its own check because it is a public API in its own right.
