---
id: rom-ggkt
status: closed
deps: []
links: []
created: 2026-08-11T03:24:59Z
type: task
priority: 1
assignee: Shane Keulen
tags: [collections]
---

# Rename CandidateSource to Library

CandidateSource is a mechanism name for a concept the domain already names. VISION §2: Store -> Library -> Smart Collections (queries over your library). The thing the engine queries IS the library.

## Design

Rename the port CandidateSource -> Library, its method all() -> entries(), and the type Candidate -> LibraryEntry. CandidateSource.fromArray becomes Library.of for tests.

This is not cosmetic. The port exists only because collections may not import catalog; once packages/library grows a real public service, this port stops being a port and the orchestrator passes the module's service directly. Naming it for the mechanism hid that. Naming it Library makes the eventual collapse obvious.

Touches: packages/collections (port, engine, index), packages/workflows (orchestrator + tests), and every test fixture that builds candidates.

## Acceptance Criteria

- No symbol named CandidateSource or Candidate remains
- The port is Library, yielding LibraryEntry
- packages/collections README describes it as the library the engine queries, and notes it collapses into packages/library later
- Full suite green
