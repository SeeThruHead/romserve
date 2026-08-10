---
id: cli-u4vh
status: closed
deps: [cli-6hna]
links: []
created: 2026-04-18T19:12:32Z
type: task
priority: 1
assignee: Shane Keulen
parent: cli-1jxp
tags: [catalog, migrations]
---

# VISION §9 migrations (all catalog tables)

Write Migrator migrations creating every table from VISION §9: roms, rom_tags, games, game_tags, import_review, smart_collections, targets, target_systems, saves, target_profiles, dats. Indexes on FKs and common lookup columns (rom_tags.tag, games.system, saves.game_id+device_id).

## Acceptance Criteria

- Migrations land in packages/catalog/src/sql/migrations/
- Test: after migrate, each table has expected columns (pragma table_info matches VISION §9)
- Test: FK constraints enforced (PRAGMA foreign_keys = ON; insert orphan FK rejected)
- Test: reruns are no-ops (migrator ledger tracks applied)
