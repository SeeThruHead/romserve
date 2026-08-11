---
id: rom-pohn
status: open
deps: []
links: []
created: 2026-08-11T15:01:38Z
type: task
priority: 2
assignee: Shane Keulen
parent: rom-qzc2
tags: [core]
---

# Import a zipped rom and store it by preference

Zip is the ordinary compressed encoding for carts and the case most users will hit. A zipped and an unzipped copy of one game must land as one store entry.

## Design

Identify by hashing the zip member, not the archive: the archive hash changes with compression level and timestamps, the member's does not.

Whether the stored blob ends up raw or zipped is the user's preference; with no preference setting yet, store what arrived and record its encoding.

## Acceptance Criteria

- A zipped rom is identified from its member hash
- Importing zipped and unzipped copies of one game leaves one store entry
- A multi-member archive is reported rather than guessed at
