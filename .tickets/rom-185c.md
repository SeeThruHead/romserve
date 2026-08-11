---
id: rom-185c
status: open
deps: [rom-qzc2]
links: []
created: 2026-08-11T04:09:22Z
type: task
priority: 1
assignee: Shane Keulen
tags: [core]
---

# CHD disc images can never match a DAT by file hash

Measured in rom-dk60: psx matched 0 of 137 and pcenginecd matched 5 of 117. Both directories are .chd files.

A CHD is a compressed container. Its file hash is the hash of the container, and every DAT — Redump or No-Intro — lists the hashes of the uncompressed track data inside. The two can never agree, so identification by file hash is structurally impossible for the format.

This is not a small corner: psx is 43GB and pcenginecd 23.6GB, together 76% of the library by bytes and the entire disc-based collection.

## Design

A CHD stores the SHA1 of its uncompressed data in its own header — that is what chdman verify checks against. Reading that field turns a CHD back into something a Redump DAT can match, without decompressing anything.

The header is documented and small: version, then a SHA1 of the data and a SHA1 of data+metadata. Reading it is a seek and a read, not a dependency on chdman.

Redump DATs list per-track hashes for bin/cue sets, so the CHD's whole-data SHA1 may still not line up with a single DAT rom entry. Establish that before building on it — measure one known CHD against its Redump entry first.

## Acceptance Criteria

- A CHD is identified from its embedded hash rather than its file hash
- Measured match rate for psx and pcenginecd after the change
- A CHD whose header cannot be read fails as unidentified, not as a crash

## Folded into rom-qzc2 — 2026-08-11

CHD is not a special case, it is one instance of the general rule the user
stated: **a rom converges to a single store entry regardless of how it is stored
on disk.** A chd and its cue+bin are one game; so are a zipped and an unzipped
copy; so were the headered and headerless NES dumps.

So this stops being "make chd matchable" and becomes "identity is the canonical
content hash, encoding is recorded separately" — rom-qzc2. What remains
specifically here is the chd mechanics: reading the embedded hashes, and driving
chdman for conversion during materialization.

Storage stays compressed. Which encoding is _stored_ is decided by what the
virtual targets can read, since a symlink cannot decompress; materialization
converts freely.
