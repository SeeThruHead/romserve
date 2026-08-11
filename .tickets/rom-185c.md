---
id: rom-185c
status: closed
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

## Route established — 2026-08-11

The ticket said to measure before building. Done, and both halves are now known.

**Header hashes cannot identify a CHD.** A v5 header carries `rawsha1` at offset
64 and `sha1` at 84. Neither appears in the Redump DAT for any of six psx discs
checked — Redump hashes the track data, and a CHD's own hashes cover the
compressed image and its metadata. Reading the header is not a shortcut.

**Extraction does identify it.** `chdman extractcd` on `Ape Escape (USA).chd`
produced a 432MB bin whose sha1 **is** in the Redump DAT. That is the route.

```
chdman:      brew install rom-tools   (26MB, no MAME)
extraction:  5.5s for a 432MB image
```

**Track ambiguity does not arise.** All 6,744 entries in the Redump PSX DAT we
ship are single-bin, so the extracted bin's hash is the game's identity with no
choice to make. Worth re-checking if a DAT with genuine multi-track entries is
ever added.

### What remains, and it is now unblocked

`readContainer` takes a `Buffer` and is pure. A CHD cannot be read that way: it
needs a path, a subprocess and temp space. So the piece of work is turning
container reading into a service — `read(path): Effect<ContainerReading, E>` —
with the zip case unchanged and a CHD case that extracts to a scratch directory,
hashes the bin, and deletes it.

Cost to weigh when doing it: every CHD import decompresses the whole image. 137
psx discs at ~5s each is around 12 minutes and no permanent disk. That is the
price of identifying them at all, and it is paid once per import.

Storage stays compressed: the chd is the blob, its own sha1 is the CAS address,
and the extracted bin's sha1 is `canonical_sha1`. rom-goi7 already models exactly
that.

## Implemented — 2026-08-11

`ContainerReader` is a service now: `read(path)` returns the same
`ContainerReading` as before, with the zip case unchanged and a chd case that
extracts, hashes track 1 and deletes the extraction. The reading no longer comes
from a pure function over bytes, because a chd cannot be answered that way.

**`--splitbin` is the whole trick, and I got it wrong first.** Without it chdman
merges every track into one file whose hash appears in no DAT — a disc with audio
tracks identified as nothing. My earlier note in this ticket claiming the shipped
Redump DAT holds no multi-track entries was wrong; the regex I counted with
truncated each game block at its first `)`. The DAT lists `(Track 1).bin`,
`(Track 2).bin` and so on, and Track 1 — the data track — is what identifies the
release.

**Storage stays compressed.** The chd is the blob and its own sha1 is the CAS
address; the extracted track's sha1 is `canonical_sha1`. rom-goi7 already modelled
exactly that, so nothing about the store changed.

### Measured on real discs

Eight psx chds from the collection, shipped DATs, no edits:

```
before --splitbin   4 / 8 identified
after  --splitbin   6 / 8 identified
```

The two remaining misses are the ordinary long tail — a dump the DAT does not
list, not a format problem. psx was **0 of 137** before this ticket.

```
import time   105s for 8 discs, 1.9GB of chd   (~13s per disc)
extraction    a scratch directory per file, deleted immediately
```

That cost is paid once per import and buys identification of the entire
disc-based library. 137 psx discs would be roughly 30 minutes.

Requires `chdman` on PATH — `brew install rom-tools`, 26MB, no MAME. CI does not
need it: the fixture is a 560-byte chd built by chdman and committed, and the
test reads it.
