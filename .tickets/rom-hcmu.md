---
id: rom-hcmu
status: in_progress
deps: [rom-i8jg]
links: []
created: 2026-08-15T22:13:20Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [cli, rpc]
---

# romserve-remote: an RPC client CLI shaped for agents

A thin client over the RPC surface, designed for an agent to drive rather than a human to read. The existing in-process CLI stays as it is; this is a second deployable that talks to a running server.

VISION 6 already states the intent — human or AI agent, same commands — but the current CLI prints tables for humans and executes in-process, so an agent cannot reach a server at all.

## Design

Thin by construction: it decodes flags into RPC requests and prints responses. No domain logic, no database, no CAS access. If it needs a rule, the rule is on the wrong side of the wire.

Output is JSON by default with stable shapes, because the consumer is a program. A --human flag can pretty-print; the default must not. Every command exits non-zero on a tagged error and prints the error tag, so an agent can branch on it without parsing prose.

Connection config (server URL, token) from environment, so an agent that has been handed a shell needs no arguments to reach the running instance.

Commands mirror the RPC groups rather than inventing verbs: review list, review propose, review confirm, import dir, collection resolve, projection preview.

Open question for whoever picks this up: whether this is a separate app or a mode of the existing CLI. Separate is the safer default — the in-process CLI has 1,775 lines of tests asserting in-process behaviour, and mixing transports in one binary risks a command silently doing the wrong one.

## Acceptance Criteria

- Default output is machine-readable JSON with documented shapes
- A tagged RPC error produces a non-zero exit and the tag on stdout
- No domain package is a dependency of this app except the shared RPC contract
- An agent with only the server URL and a token can list the review queue and confirm a match
- Works against a server in a container, not just localhost

## Notes

**2026-08-15T22:20:53Z**

CORRECTION 2026-08-15 — supersedes the design above.

Not 'agent-shaped'. The CLI exposes the FULL RPC surface — every endpoint the web frontend calls, the CLI can call. Same endpoints, no subset, no separate agent API. No MCP.

The frontend will list roms, inspect the CAS, build smart collections, configure targets. All of that must be doable from the CLI because both are clients of the same RPC server.

The 'separate app vs mode of the existing CLI' question is CLOSED: separate. The existing in-process CLI stays as it is; this is a new client that talks to a running server.

Design rule: if the frontend can do it and the CLI cannot, the ticket is not done.

**2026-08-15T22:24:03Z**

NAME DECIDED 2026-08-15: the new RPC-client CLI is `romctl`, in apps/romctl.

The existing in-process CLI is renamed `romserve-local` (see the rename ticket). `romserve` is freed for the product and the server.

romserve-local import ./roms in-process, local sqlite, no server
romctl import ./roms RPC to a running server

Chosen because they share no prefix — an LLM or a shell completion cannot slide from one to the other, which `romserve` vs `romserve-remote` invited.

Hard guard, and it belongs in this ticket: romctl REQUIRES a server URL and exits non-zero immediately without one. Reaching for the wrong binary must fail loudly, never silently run in-process against a different database. romctl links no domain package and constructs no service layer — if it can run with the server down, it is wrong.

**2026-08-15T23:17:06Z**

romctl implemented with full 17-endpoint command map, stable JSON, --human output, token support, and mandatory ROMSERVE_URL/--url. Tests (3 passed), typecheck/lint/format pass. End-to-end container/server verification awaits real handlers.

**2026-08-16T00:06:47Z**

Full 18-endpoint RPC map now includes confirmStandalone; ROMCTL tests pass under Moon. End-to-end server/container verification remains.
