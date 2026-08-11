---
id: rom-3ywg
status: open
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
