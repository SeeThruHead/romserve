---
id: cli-6hna
status: closed
deps: [cli-h166]
links: []
created: 2026-04-18T19:12:12Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, foundation]
---

# Catalog Migrator setup (sql_migrations ledger)

Wire @effect/sql Migrator against the SqlClient. Empty migration set. Running the migrator on a fresh DB creates the sql_migrations ledger table.

## Acceptance Criteria

- Migrator Layer composes on top of SqlClient
- Test: run migrator on empty DB, assert sql_migrations table exists (query sqlite_master)
- Test: running migrator twice is idempotent (no errors, ledger unchanged)
