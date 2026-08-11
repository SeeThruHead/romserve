---
id: rom-pi35
status: open
deps: []
links: []
created: 2026-08-11T02:09:17Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [cli]
---
# Illegal states: ImportPlan is a struct of optional fields

apps/cli ImportPlan permits combinations that cannot occur.

## Design

Today:
  { filename, sourcePath, sha1, status: 'MATCHED'|'UNKNOWN', system?, canonicalName?, casPath }

This permits UNKNOWN carrying a canonicalName, and MATCHED carrying neither system nor canonicalName. Both are meaningless.

Make it a tagged union mirroring ImportOutcome, which is already a union in catalog — the CLI reintroduced the flag-plus-optionals shape the domain had correctly avoided:
  Matched { filename, sourcePath, sha1, casPath, system, canonicalName }
  Unknown { filename, sourcePath, sha1, casPath }

renderPlan's column accessors currently use p.system ?? '-' — the union makes the absence explicit at the match site instead.

## Acceptance Criteria

- ImportPlan is a Schema tagged union; the optional fields are gone
- A matched plan without a system is a compile error
- renderPlan matches on the tag
- CLI output is unchanged

