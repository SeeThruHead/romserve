---
id: rom-vbmy
status: closed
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

## Decisions taken during implementation

- **Folded into rom-gk7m's commit.** One client and one migrator turned out to be
  the same change: the cross-domain transaction test could not pass while two
  migrators existed, because each ran against its own bookkeeping table and the
  composition rebuilt one of them.
- **Migration ids are global, so domains get numeric blocks.** A single migrator
  requires globally unique ids, and both domains had numbered theirs `1`
  ("Found duplicate migration id's"). Each domain now owns a block — catalog
  1000-1999, collections 2000-2999, and the next domain takes 3000 — which keeps
  a domain able to add migrations without coordinating with anyone, while
  guaranteeing uniqueness. The alternative, a single globally-ordered sequence,
  would force cross-domain coordination on every migration.
- **Domains export migrations as data and run no migrator.** `catalogMigrations`
  / `collectionsMigrations` are plain records. The shell (apps/cli) composes them
  into one `SqliteMigrator` over one `romserve_migrations` table. Tests compose
  the same way via `TestDatabase.migratorFor`.
