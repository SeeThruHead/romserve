---
id: rom-9cmx
status: closed
deps: []
links: []
created: 2026-08-15T22:24:03Z
type: chore
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [cli]
---

# Rename the in-process CLI to romserve-local

Free the name `romserve` for the product and the server, and make the in-process CLI say what it is at every call site.

Small: the bin entry in apps/cli/package.json, the Command.make name in main.ts, and references across 23 files under apps/cli/src (mostly tests asserting help output).

## Design

Binary and command name become `romserve-local`. The directory apps/cli can stay or become apps/romserve-local — renaming it is tidier but touches moon.yml, tsconfig references and the project graph, so decide based on appetite.

Behaviour does not change. This is naming only, and the existing tests are the proof — they should pass unmodified apart from the expected name.

## Acceptance Criteria

- The in-process binary is `romserve-local`
- Its --help states it runs in-process against a local database and talks to no server
- All existing apps/cli tests pass with only the name updated
- No remaining bin or command named plain `romserve`

## Notes

**2026-08-15T22:54:04Z**

Started naming cleanup while RPC server work proceeds.

**2026-08-15T23:17:06Z**

Verified romserve-local help, binary rename, existing Bun CLI tests (56 passed, 1 skipped), root typecheck, lint, and format checks. No plain romserve bin or Command.make remains.
