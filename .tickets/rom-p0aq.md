---
id: rom-p0aq
status: open
deps: []
links: []
created: 2026-08-11T02:09:17Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-g93m
tags: [collections]
---
# Illegal states: virtual collections and size budgets

SmartCollection uses a runtime refinement to reject Fit(bytes) on a virtual collection. A check standing in for a modelling decision.

## Design

Today a cross-field filter rejects materialization === 'virtual' combined with a Fit operator, because symlinks consume no space. The combination is still typeable, still constructible, and only fails at decode.

Split the variants so it cannot be expressed:
  VirtualCollection    { query (no Fit operator in its operator union), layout, path }
  MaterializedCollection { query (Fit permitted), layout, path, ... }

The operator union differs per variant, so Fit is simply not a member of a virtual collection's query. The refinement, the queryOf JSON-parsing helper it needed, and the test asserting the refinement all go away.

Note the knock-on: the fitOnlyWhenMaterialized filter had to parse the JSON column to inspect the query, because struct checks run against the encoded row too. That whole workaround exists only because of this modelling choice.

## Acceptance Criteria

- No cross-field refinement remains on SmartCollection
- Fit(bytes) on a virtual collection is a type error, not a decode error
- The JSON-parsing helper inside the check is deleted
- Full suite green

