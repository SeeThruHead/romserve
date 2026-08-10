---
id: rom-vbmy
status: open
deps: [rom-gk7m]
links: []
created: 2026-08-10T07:27:46Z
type: task
priority: 0
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---
# Migrations as per-domain data, composed by the shell

Each domain exports its migrations as data; the shell composes them into one migrator with one bookkeeping table.

## Design

Currently catalog runs SqliteMigrator with table 'sql_migrations' and collections runs a second one with 'collections_migrations'. Two migrators is the same mistake as two clients wearing a different hat.

Each domain exports a plain migrations record (name -> Effect). The shell orders them and runs a single migrator against a single bookkeeping table.

Constraint to preserve: a given migration touches ONE module's tables only. That is what keeps migrations ownable by their domain without the domains knowing about each other. Cross-module schema changes are two migrations, not one.

## Acceptance Criteria

- One SqliteMigrator in the repo, in the shell, one bookkeeping table
- Each domain exports migrations as data and runs no migrator itself
- collections_migrations table removed
- Ordering is explicit and deterministic
- Each migration statement touches a single domain's tables

