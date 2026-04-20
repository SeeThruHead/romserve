---
id: cli-h166
status: closed
deps: []
links: []
created: 2026-04-18T19:12:12Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, foundation]
---
# Scaffold catalog package + SqlClient layer

Create packages/catalog with package.json, tsconfig.json, moon.yml, src/index.ts. Wire @effect/sql-sqlite-bun SqlClient as an Effect Layer (in-memory for tests, file-backed for prod). No tables yet — this is the connection plumbing only.

## Acceptance Criteria

- packages/catalog scaffolded and typechecks
- SqlClient Layer opens in-memory SQLite
- Test: provide Layer, execute `sql`SELECT 1 as n`` via SqlClient, assert n === 1

