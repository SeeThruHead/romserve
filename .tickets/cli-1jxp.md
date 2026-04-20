---
id: cli-1jxp
status: open
deps: []
links: []
created: 2026-04-18T19:09:15Z
type: epic
priority: 1
assignee: Shane Keulen
tags: [core, catalog, workflows, cli]
---
# Real import pipeline (CAS writer + Catalog persistence)

Flip the importer from dry-run to persistent. On import: hash each file, match against DatCatalog, then route through the Matched | Inferrable | Refused discriminated union — matched files write blob into SHA1-sharded CAS and upsert games/roms/rom_tags in a single SQLite transaction; inferrable files land in CAS with a pending import_review row holding proposed tags; refused files stay on disk with an import_review row only. Copy-not-move so sources survive dev iteration. Idempotent: re-importing a file whose SHA1 is already in the CAS is a no-op on the blob but still ensures the DB row exists (covers same-file-from-multiple-sources per VISION §3.1).

## Design

Stack: @effect/sql-sqlite-bun (SqlClient, transactions), @effect/sql SqlSchema (Schema↔row), @effect/sql Migrator (migrations as Effect values). No Drizzle.

Catalog package layout (per VISION §5/§12/§13):
  packages/catalog/
    src/
      schema/                Effect Schema domain types — single source of truth
      sql/                   Migrator migrations; SqliteClient layer
      repository/            single-table write primitives (internal)
                               RomRepository, GameRepository, RomTagRepository, GameTagRepository, ImportReviewRepository
      query/                 cross-table read projections grouped by consumer (internal)
      GameCatalog.ts         public Service — commands (persistImport)
      index.ts

Import outcome as Schema tagged union:
  ImportOutcome =
    | Matched    { rom, gameId, tags }
    | Inferrable { rom, proposedTags, inferenceEvidence }
    | Refused    { sourcePath, reason }

Write/read split: repositories are single-table write primitives; reads that span tables go direct via SqlSchema projections grouped by consumer (not by table). Services are the public surface. Service method bodies are Effect pipelines composing repos inside sql.withTransaction — no separate Command layer.

Orchestrator (NOT a domain event bus): packages/workflows/ImportFlow.ts composes
  Scanner.list → Hasher.hashAll → DatMatcher.classify → CasWriter.writeAll → GameCatalog.persistImport
wrapped in sql.withTransaction. All errors flow through Effect error channel. No outbox, no PubSub — Effect pipelines carry errors and telemetry spans already; events can be added later if a genuine fan-out pattern appears.

CasWriter lives in packages/core/src/cas/ (Store domain). Copy-then-verify: copy to a temp path, verify SHA1 of written bytes, rename into sharded path. On verify failure, delete temp and fail the workflow.

## Acceptance Criteria

- @effect/sql-sqlite-bun SqlClient layer wired; @effect/sql Migrator runs on startup; VISION §9 tables exist (roms, rom_tags, games, game_tags, import_review, smart_collections, targets, target_systems, saves, target_profiles, dats)
- packages/catalog scaffolded with schema/, sql/, repository/, query/ and public Services exported from index.ts
- Each repository is an Effect Service, single-table, Schema-bound via SqlSchema
- GameCatalog.persistImport(outcomes: ImportOutcome[]) writes atomically via sql.withTransaction
- CasWriter service in packages/core/src/cas/ writes SHA1-sharded blobs via copy-then-verify
- packages/workflows/ImportFlow.ts orchestrates the full pipeline end-to-end
- CLI "romserve import <dir>" actually writes; "--dry-run" flag preserves current read-only behavior
- Re-running import on an already-imported directory: zero new blob writes, zero new rom rows, clean exit
- Every new Service (CasWriter, GameCatalog, each repository) has a README per §13 documenting its public surface
- Property-based test: every ingested file has either rom.game_id set OR an import_review row — never neither, never both, never the import writes partial state on failure

