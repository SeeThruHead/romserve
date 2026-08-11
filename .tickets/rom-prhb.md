---
id: rom-prhb
status: closed
deps: [rom-3ywg]
links: []
created: 2026-08-11T05:10:01Z
type: task
priority: 1
assignee: Shane Keulen
tags: [ops]
---

# Merge projection-slice to master

Fourteen commits sit on projection-slice: the ProjectionFs port, the rsync service and RsyncProjection, the catalog-backed Library, romserve project and collection, the closed SystemSlug set, DAT-to-system mapping, real sizes, and DAT titles.

It is green and proven against the real collection, but it has never been reviewed by anything other than the machine that wrote it.

## Design

Do not merge before CI is green on the branch (rom-3ywg). The whole point of standing CI up first is that this merge is the first thing it should have an opinion about.

Fast-forward if master has not moved.

## Acceptance Criteria

- CI green on projection-slice at Forgejo
- master contains the slice
- The branch's work is described in the merge, not just listed

## Outcome

Merged via the Forgejo API as PR #1, rebase strategy, so master is a
fast-forward of projection-slice with no merge commit. Head is 4f54979.

CI was green on be3cdbd before the merge; run 59 on a throwaway branch proved
the pipeline reports red, so green means something.
