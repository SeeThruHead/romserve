---
id: rom-i8jg
status: in_progress
deps: [rom-c184]
links: []
created: 2026-08-15T22:12:51Z
type: task
priority: 0
assignee: Shane Keulen
parent: rom-7ma0
tags: [server]
---

# apps/server: the RPC server

A long-running Effect server exposing the RPC groups from rom-c184, owning the SQLite catalog and the CAS, configured entirely from the environment.

apps/server exists as a 1-line stub today.

## Design

Effect HttpApi hosting the RPC groups (VISION 6), Bun runtime, BunServices for the platform layer — the same layer shape main.ts already builds for the CLI.

VISION 5: one client per deployable. The server builds its layer graph once at startup and holds it for process lifetime; it does not construct a client per request. The existing SingleClient test in workflows already asserts one database client serves every domain — that invariant carries over.

Config from varlock/.env.schema, which already declares PORT, HOST, DATABASE_PATH, CONTENT_DIR. Add whatever the watch folder and telemetry need rather than reading process.env ad hoc.

Health endpoint reports migration state and store reachability, because the container orchestrator needs a real readiness signal, not a 200 from a process that cannot see its disk.

## Acceptance Criteria

- Server boots, runs migrations, serves the RPC groups, and survives a client disconnecting mid-call
- One database client and one store layer for process lifetime, asserted by a test
- Config comes from the environment schema; no bare process.env reads in domain or workflow code
- Health endpoint distinguishes starting, ready, and degraded (store or db unreachable)
- Graceful shutdown: in-flight imports finish or checkpoint, the process does not drop a half-written projection

## Notes

**2026-08-15T22:54:04Z**

RPC contract foundation is implemented in packages/rpc. Server shell is now under implementation; domain handlers remain to be wired.

**2026-08-15T23:17:06Z**

Server shell exists with JSON-RPC POST /rpc, environment schema config, lifecycle health routes, one database layer, and graceful Bun shutdown. Server tests (9 passed), root typecheck/lint/format pass. Domain RPC handlers and active store reachability probing remain incomplete.

**2026-08-16T00:03:37Z**

Moon validation completed: all 15 project typechecks, all 15 lint tasks, all 15 format tasks, and full 30-task test graph pass. External container/Unraid/Maple verification remains unavailable.
