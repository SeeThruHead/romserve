---
id: rom-dtb4
status: closed
deps: []
links: []
created: 2026-08-11T03:25:21Z
type: task
priority: 2
assignee: Shane Keulen
tags: [core]
---

# DatName branded type

DatMatch.datName is the title of a published DAT ('Nintendo - Super Nintendo Entertainment System'). It is typed string out of laziness — it is the identity of a DAT file, not prose.

## Design

Brand it. It is not free text like a game title: it names a published artefact and is compared for equality. Lives in core with the DAT types, not kernel — one module uses it.

## Acceptance Criteria

- DatName is branded and used by DatMatch and the DAT header
- A game title stays a plain string; the ticket records the distinction

## Outcome

`DatName` is branded in `packages/core/src/dat/parse.ts`, beside the DAT types.
It is used by `DatHeader.name`, `DatMatch.datName`, and the CLI's `MatchedPlan`.

**The distinction, recorded.** A DAT name identifies a published artefact and is
compared for equality — it is looked up, matched, and (today) decoded into a
`SystemSlug`. A game title is none of those things: two games may share one,
nothing is keyed by it, and it exists to be shown to a person. Identity is
branded; prose stays a string.

**A DAT with no name is now rejected at parse.** Both parsers previously fell
back to `""`, which then travelled all the way to the slug lookup and failed
silently there. `requireDatName` throws, in the same style as the existing
"missing `<header>`" error, and a test pins it.

It lives in core rather than kernel: one module uses it, which is the same test
that sent `Iso8601` and `GameId` back where they came from.
