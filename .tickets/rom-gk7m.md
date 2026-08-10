---
id: rom-gk7m
status: closed
deps: []
links: []
created: 2026-08-10T07:27:46Z
type: task
priority: 0
assignee: Shane Keulen
parent: rom-q9tn
tags: [architecture]
---

# One SqlClient, owned by the shell

Delete the duplicate SqlClient from collections. A deployable has exactly one database client; the shell provides it to every module at mount.

## Design

In a modular monolith a module contains everything it needs EXCEPT platform concerns. HTTP mounting, the database connection, and the telemetry exporter are supplied by the application shell and injected when modules are mounted. A domain must never construct a client.

Current defect: packages/collections/src/sql/client.ts calls SqliteClient.layer() and packages/catalog/src/sql/client.ts does the same. Two clients means two connections: with ':memory:' that is two entirely separate databases, and against a file it is two connections contending on SQLite's write lock with no transaction able to span them. Any flow that imports and updates the catalog atomically is already broken by this.

The repositories are already correct — their Default layers declare Layer<Repo, never, SqlClient>, i.e. they REQUIRE a client. The bug is only that the packages also PROVIDE one.

Move client construction to the shell (packages/server, or a dedicated platform package if that reads better). Domains keep requiring SqlClient and nothing else. Tests get the client from a shared test-shell layer, not from a per-domain one.

The reason the duplicate was written: eslint-plugin-boundaries forbids collections importing catalog, and the client lived inside catalog. The right conclusion was that the client was never a domain concern — not that it should be duplicated.

## Acceptance Criteria

- Exactly one SqliteClient.layer() call in the repo, in the shell
- packages/collections/src/sql/client.ts deleted; catalog's client moved, not copied
- Every domain package's public layers require SqlClient and provide none
- A test proves one transaction can span a catalog write and a collections write
- Shared test-shell layer used by every domain's tests

## Decisions taken during implementation

- **Shells live in `apps/`, not `packages/`.** Investigated rather than assumed:
  `packages/server` is an empty stub (`// @romserve/server`) that VISION §5
  describes as HttpApi _handlers_, consumed by an app — not a process entry
  point. The only composition root that exists today is `apps/cli`
  (`persistentImport`), so the CLI is currently the only deployable.
- **`packages/platform` holds the client constructor; apps compose it.** A
  reusable platform package is still right — a future `apps/server` or desktop
  app should share the same constructor rather than each writing its own — but
  the act of _constructing_ a client belongs to the shell in `apps/`.
- **Domains take `@romserve/platform` as a devDependency only.** Production code
  in a domain never imports it; it requires the `SqlClient` tag, which comes
  from `effect` itself. Tests need a concrete client, and that is the one place
  a domain references the platform package.
