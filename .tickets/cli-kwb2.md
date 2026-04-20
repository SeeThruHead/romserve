---
id: cli-kwb2
status: closed
deps: [cli-u4vh, cli-16x6]
links: []
created: 2026-04-18T19:12:32Z
type: task
priority: 2
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, repository]
---
# RomRepository (single-table write primitive)

Effect Service in packages/catalog/src/repository/RomRepository.ts. Methods: upsert(Rom), findBySha1(Sha1), deleteBySha1(Sha1). Schema-bound via SqlSchema. Single-table only — no joins, no cross-table writes. Internal (not exported from index.ts).

## Acceptance Criteria

- Test: upsert → findBySha1 round-trip (encoded/decoded via Schema)
- Test: upsert of existing sha1 replaces row (idempotent)
- Test: findBySha1 on missing returns Option.none
- Test: Schema rejects malformed input before hitting SQL

