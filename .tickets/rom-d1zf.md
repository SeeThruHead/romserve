---
id: rom-d1zf
status: closed
deps: []
links: []
created: 2026-04-18T16:59:42Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-uj9o
tags: [core, effect]
---
# Hasher Effect Service

Effect Service wrapping Bun's file hashing. Computes SHA1 (primary), CRC32, and MD5 for a given file path in a single streaming pass where possible. TDD: start with failing tests for each hash over known fixtures, then implement. Service interface only — no concrete class exported; consumers depend on the tag.

## Acceptance Criteria

- Service tag + Layer in packages/core/src/hasher/
- hashFile(path): Effect<{ sha1, crc32, md5 }, FsError>
- Hashes stream from disk, not read-into-memory
- Tests pass for NES/SNES/GB fixtures with known hashes

