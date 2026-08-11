---
id: rom-goi7
status: closed
deps: []
links: []
created: 2026-08-11T15:01:38Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-qzc2
tags: [catalog]
---

# Catalog records canonical identity, blob hash and encoding

The foundation the rest of rom-qzc2 stands on. Today a rom row has one hash, which is both its store address and its identity. Those are two facts and they diverge the moment a blob is an encoding of the canonical dump rather than the dump itself.

## Design

roms keeps sha1 as the blob's CAS address. It gains:

- canonical_sha1 — the hash the DAT publishes, the rom's identity
- encoding — how the stored blob is encoded (raw, zip, chd)

UNIQUE on canonical_sha1 is what makes one game one entry.

For a rom stored raw the two hashes are equal, which is every rom in the catalog today, so the migration backfills canonical_sha1 = sha1 and encoding = 'raw'.

A second encoding of a game already held is a no-op at import. Replace-on-preference-change is out of scope here — there is no preference setting yet.

## Acceptance Criteria

- roms carries canonical_sha1 and encoding, unique on canonical_sha1
- Importing two blobs with one canonical identity leaves one rom row, the first
- Existing rows migrate to canonical_sha1 = sha1, encoding = raw
- A real import still works end to end against files from the NAS

## Outcome

`roms` keeps `sha1` as the blob's CAS address and gains `canonical_sha1` (the
game's identity, what the DAT publishes) and `encoding` (`raw` | `zip` | `chd`),
with `canonical_sha1` unique. `ImportOutcome` carries both, and for a raw import
the two hashes are the same value.

**`RomRepository.upsert` returns `"stored" | "already-held"`** rather than void.
A second encoding of a game already held is a no-op — but the caller writes
`rom_tags` and `import_review` rows that reference the rom by sha1, so it has to
know. Returning void gave a foreign key to nothing, which is how the first
attempt failed.

The check is a read rather than a second `ON CONFLICT` clause. SQLite would not
take two conflict targets on that statement, and the read states the rule
plainly.

**Migration ids are global now, not per module.** They were prefixed per module —
catalog `1xxx`, collections `2xxx` — but the shells run one ledger across every
module, and a migration only applies when its id is above the highest already
applied. So `1002_blob_identity` sorted below an applied `2001` and was silently
skipped on every existing database. Renumbered `3001`, with two tests: one
asserting new catalog migrations sort above everything shipped, one applying the
new migration to a database left at the previous schema.

That was found by migrating a real database rather than a fresh one, which is the
only way it shows up.

### Verified against the real collection

95 real pcengine roms:

```
rows 95   canonical_sha1 = sha1 on 95   encodings: raw   distinct canonical: 95
re-import → still 95 rows
```

A pre-existing 95-row database from an earlier session migrated in place: the two
columns appeared and `canonical_sha1` backfilled to `sha1` on every row.
