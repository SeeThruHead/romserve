---
id: rom-s5gt
status: open
deps: [rom-o3bs]
links: []
created: 2026-08-10T07:28:04Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---
# Forbid imperative loops in lint

Add no-restricted-syntax rules so loops cannot come back. Nothing currently catches them, which is how 15 were written in one sitting.

## Design

oxlint no-restricted-syntax entries for ForStatement, ForOfStatement, ForInStatement, with a message pointing at array methods / Effect.forEach / Stream. Applies to tests as well as source.

## Acceptance Criteria

- Rule present in .oxlintrc.json and firing on a deliberately added loop
- pnpm run lint green with zero suppressions of the new rule

