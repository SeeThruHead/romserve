---
id: rom-lbbr
status: closed
deps: []
links: []
created: 2026-08-11T02:09:40Z
type: task
priority: 3
assignee: Shane Keulen
parent: rom-g93m
tags: [architecture]
---

# Illegal states: sentinels and boolean flags

Four places where a null, a boolean, or two parallel containers encode a distinction a union should carry.

## Design

1. collections Layout.convertFrom: Record<RomFormat, string | null> — null is a magic sentinel meaning 'skip this game entirely', while a string means 'convert to this'. Should be Record<RomFormat, ConvertTo { format } | Skip>. Today a reader cannot tell 'skip' from 'missing key' without reading planProjection.

2. core CasWriteResult { path, skipped: boolean } — a boolean discriminating two outcomes. Written { path } | Skipped { path } says it in the type. The call site already branches on it.

3. apps/cli TelemetryConfig { serviceName, serviceVersion, endpoint, console, disabled } — 'disabled: true' with an endpoint and console flag set is representable and meaningless. Disabled | Enabled { endpoint, console, serviceName, serviceVersion }.

4. targets SymlinkProjection Existing { links: Map<name, sha1>, foreign: Set<name> } — the same name can appear in both containers, which is contradictory. One Map<RelativePath, Link { sha1 } | Foreign> makes it impossible.

## Acceptance Criteria

- convertFrom's skip case is a named variant, not null
- CasWriteResult is a union; the boolean is gone
- TelemetryConfig cannot be disabled-with-an-endpoint
- A projection entry cannot be both a link and a foreign file
