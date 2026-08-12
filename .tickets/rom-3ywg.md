---
id: rom-3ywg
status: closed
deps: [rom-k117]
links: []
created: 2026-08-11T05:09:52Z
type: task
priority: 0
assignee: Shane Keulen
tags: [ops]
---

# CI: run the gate on Forgejo with Dagger

Nothing has ever run this test suite except one laptop. Every claim of green in every ticket so far rests on that.

homelab already has the pattern: .forgejo/workflows/dagger.yml installs the dagger CLI and calls @func() methods from a TypeScript module, with every step wrapped in scripts/ci/span so the run becomes a trace in Tempo and appears on the Grafana 'Forgejo CI' dashboard.

## Design

A dagger/ module mirroring homelab's, exposing two functions:

- check(source) — typecheck, oxlint, eslint, dprint check
- test(source) — moon run :test

Both split so a red suite and a lint slip are distinguishable at a glance in the trace.

**Base image must be bun, not node.** @effect/sql-sqlite-bun imports bun:sqlite, so every test touching a database dies under node. oven/bun:1 with pnpm via corepack. The runner's catthehacker/ubuntu:act-22.04 image only needs to host the dagger CLI; the work happens in dagger's own containers.

Cache mounts for the pnpm store and .moon/cache, or every run pays a full install.

Copy homelab's otel-setup / span / otel-end scripts so both repos report into one dashboard. The workflow triggers on push to any branch — the point is catching a red branch before it merges, not only after.

## Acceptance Criteria

- A push to Forgejo runs check and test on the runner
- The pipeline is red when a test fails and green when it passes, proven by pushing a deliberate failure once
- Per-step timings appear in Tempo under service.name forgejo-ci
- A second run with no changes is meaningfully faster than the first

## Outcome

`dagger/src/index.ts` exposes `check` (typecheck, oxlint, eslint, dprint) and
`test` (`moon run :test`). `.forgejo/workflows/dagger.yml` runs both on the
`homelab` runner, wrapped in the same `scripts/ci/span` as homelab.

**Base is node with Bun installed on top.** The repo needs both: the tests run
under Bun for `bun:sqlite`, and pnpm 11 needs `node:sqlite`, which Bun does not
provide. `oven/bun:1` alone cannot install pnpm.

Four things had to be added to the image because they live on the developer's
machine and are not dependencies: **moon** (pinned to 2.1.4), **rsync** (the
Rsync service shells out to it — 14 tests failed without it), **chromium** via
playwright (packages/ui runs in a real browser), and **xz-utils** (moon's
installer untars `.tar.xz`).

`node:24-trixie-slim`, not bookworm: dprint's prebuilt binary needs glibc 2.39.

`.moon/workspace.yml` said `defaultBranch: main`. This repo's is `master`, and
moon shells out to git and fails outright when it cannot resolve it — so this
was only ever going to work on a machine that never checked.

Caches: pnpm store, `.moon/cache`, playwright download.

### Proven both ways

```
run 58  projection-slice  success
run 59  ci-red-proof      failure   (a deliberately failing assertion)
```

The red branch was pushed, observed failing, and deleted. A pipeline that has
only ever been green is a pipeline nobody has tested.

Traces land in Tempo under `service.name=forgejo-ci` — two `pipeline` roots at
115s and 130s — so the runs appear on the existing Grafana dashboard alongside
homelab's.

## CI was reporting green without running anything — 2026-08-11

Found while adding the chd tests. `dagger call test` printed
`32 completed (32 cached)` in under two seconds: moon's cache directory rode in
on the mounted source, and moon believed it. Every task reported as cached and
nothing executed.

So every green run before this one proved only that the container could start.
The red proof on run 59 passed because the branch had never been built before, so
there was no cache entry to inherit — which is exactly why it did not surface.

Fixed properly: the source argument declares what must never leave the host, via
`@argument({ ignore: [...] })` — `node_modules`, `.moon/cache`, `dagger/sdk`,
build output. Deleting the cache inside the container was the first attempt and
was the wrong shape: it patched one symptom of a mount that should never have
carried host state in the first place.

**A local `dagger call` and a CI run must be the same run.** That is the whole
point of the tool, and it only holds if the container starts from what a fresh
checkout has. Verified by populating a 15MB local moon cache and confirming the
container still executes all 32 tasks with none reported as cached.

Which also means the two CI failures this ticket caused — a missing `chdman` and
a broken workspace edge — were both reproducible locally with one command, and
should have been found before pushing.

With the cache cleared the suite genuinely runs, and it immediately failed for a
real reason — `chdman` was missing from the image. Added `mame-tools`.
