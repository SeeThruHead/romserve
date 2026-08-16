---
id: rom-7ma0
status: open
deps: []
links: []
created: 2026-08-15T22:12:25Z
type: epic
priority: 0
assignee: Shane Keulen
tags: [architecture, server]
---

# RomServe runs as a service, not a command

Today RomServe is a CLI that executes domain services in-process and exits. The library it manages lives on a NAS that is always on; the work it does — importing, deduping, resolving collections, reconciling projections — is continuous, not a thing you invoke.

Make it a running service: an Effect RPC server in a container on Unraid, with a watch folder that imports whatever lands in it, and a thin RPC client CLI that agents drive. The existing in-process CLI stays exactly as it is — it is a working, tested surface over the same services and there is no reason to break it.

The point of the RPC surface is that an agent can drive RomServe. The concrete case: import leaves ~30% of a real library unmatched (VISION 3.1 measured 542/1677 on SNES), nearly all of it romhacks and homebrew that no DAT will ever carry. Those files are already in the CAS under their own SHA1, which is correct and stays. What is missing is any way to act on them. An agent that can list the review queue, read filenames and folder context, look a title up, and record a match closes that loop without a human clicking through a UI.

## Design

Three deployables over one set of domain services:

romserve existing in-process CLI, unchanged
romserve-server RPC server + watch folder, containerised
romserve-remote thin RPC client, agent-shaped output

VISION 5 already says any module may move to another process at any time, and that each deployable gets one client. The domains are already lift-clean as of rom-6qsa — they expose verbs, declare no internal dependencies, and construct no IO — so the RPC layer is a new shell over them, not a refactor of them.

Schema-first throughout (VISION 12): every RPC request and response is an Effect Schema, so the wire format, the OpenAPI description and the TS types are one declaration.

Telemetry is not an afterthought here. A background service that imports on its own is only debuggable through traces, so full OpenTelemetry coverage ships with the server rather than after it.

## Acceptance Criteria

- romserve-server runs in a container on Unraid against the real library
- Dropping a folder of roms into the watch directory imports them, dedupes against the CAS, and refreshes affected smart collections, with no human action
- An agent can list unmatched files, propose matches, and confirm them over RPC
- Every operation the server performs emits traces to Maple
- The existing in-process CLI still works and its tests still pass

## Notes

**2026-08-15T22:20:53Z**

CORRECTION 2026-08-15: the CLI is a full-surface RPC client, not an agent-specific tool. Frontend and CLI are peers over one RPC API. No MCP.

**2026-08-15T23:29:54Z**

Repository guidance now requires Green-phase work to pass full TypeScript typecheck, lint, and format gates via pnpm run check; test-only passes are insufficient.

**2026-08-16T00:03:37Z**

Fixed global migration allocation and Moon graph defects found during audit: timestamped new migrations with migration:new generator, library migrations included in ordering coverage, RPC Moon test override removed, and full Moon test/typecheck/lint/format graph is green.

**2026-08-16T00:06:01Z**

Review fixes verified: global timestamp migration IDs, migration:new generator, library included in migrationOrdering coverage, RPC Moon config inherits shared bounded Vitest wrapper, and full Moon test/typecheck/lint/format gates pass.
