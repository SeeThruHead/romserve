---
id: rom-qzc2
status: closed
deps: []
links: []
created: 2026-08-11T14:40:23Z
type: epic
priority: 1
assignee: Shane Keulen
tags: [core]
---

# One store entry per rom, whatever the encoding

A CHD and the cue+bin it came from are the same game. So are a zipped and an unzipped copy, and a headered and headerless NES dump. Today each pair would be two store entries with two different hashes, so a query for one game returns it twice and the store holds the same content more than once.

The store key has to become the hash of the canonical content — what No-Intro or Redump publishes — rather than the hash of whatever bytes happen to be on disk. The blob is an encoding of that content, and which encoding gets recorded.

## Design

Three pieces:

1. **Identify against the canonical form.** Open the container, hash what is inside, key the entry by that. For CHD that means reading the embedded hashes or extracting; for zip, hashing the member.

2. **Record the encoding on the blob.** The store gains a notion of how a blob is encoded (raw, zip, chd) alongside its own integrity hash. Identity and representation stop being the same field.

3. **Convert while materializing.** A device wanting CHD gets CHD, one wanting cue+bin gets that. This is the same seam as the format conversion the layout already declares.

**Which encoding to store is decided by the virtual targets.** Materialization can convert; virtualization cannot, because a symlink cannot decompress. So the stored encoding must be one every virtual target can read, and within that, the smallest wins. Zip is the ordinary case — most emulators read zipped roms directly.

Normalising the file on disk is also valid and is often better: the NES headers were stripped so that what is stored IS the canonical dump, which needs no special case anywhere. Prefer that when the conversion is lossless and the canonical form is the one you want on disk.

## Acceptance Criteria

- Importing a chd and its cue+bin produces one store entry
- Importing a zipped and an unzipped copy of one rom produces one store entry
- The encoding of a stored blob is recorded and queryable
- A materialized projection can emit an encoding different from the stored one
- A virtual projection of an encoding not held fails clearly rather than silently delivering something unreadable
- VISION records the rule that stored encoding is chosen by the virtual targets

## Encoding support is per (target, system) — 2026-08-11

Refined with the user.

A target does not simply "support zip". It may read zipped carts for one console
and refuse them for another, so support is a property of the pair. Targets
declare what they can read per system, and everything else is derived.

Worked example from the fleet: the MiSTer mounts roms over SMB, which makes it a
**virtual** target — it reads the store's blobs through the projection's
symlinks. So whatever the MiSTer cannot open cannot be stored, for the systems it
runs. Systems it has no core for are unconstrained by it.

**The store's encoding is the user's choice and is never changed automatically.**
Compressed is the default because it suits nearly every fleet. When a target
cannot read what is stored, romserve reports the conflict — naming target, system
and encoding — and stops there. It does not re-encode a library because one
device disagreed.

Because support is declared rather than assumed, that guidance is a check the
tool runs against the actual fleet, not a paragraph in a README the user has to
map onto their own hardware.

How the user then acts on it — a global setting, a per-system override, a
one-shot conversion command — is still open.

## Resolved: addressing and identity are separate mechanisms — 2026-08-11

The earlier framing — "the store key becomes the hash of the canonical content" —
was wrong, and it is what made this look complicated. Two different things were
being collapsed into one.

**The store keeps addressing bytes.** `path = sha1(contents)`, unchanged. That is
the property that makes a CAS worth having: a blob is verifiable by rehashing it,
deduplication is automatic, and integrity needs no index to check. Keying the
store by canonical identity would throw all of that away and require a second
hash stored elsewhere just to verify a file.

**"One game, one representation" is a rule about what goes in, not how it is
addressed.** The catalog holds, per rom:

- its canonical identity — the hash the DAT publishes
- the hash of the blob actually stored, which is its CAS address
- the encoding of that blob (raw, zip, chd)

A unique constraint on canonical identity gives one blob per game. A second
encoding of a game already held is a no-op at import; it becomes a replace only
when the user has changed their preferred encoding.

So the whole thing is **one extra column and a unique index**, not a new
addressing scheme.

For a rom stored raw and unmodified, canonical identity and blob hash are the
same value — which is every cart system today, after the NES set was unheadered.
They diverge only where the stored form is an encoding of the canonical one.

**Consequence, and it is the only one:** "do I have Chrono Trigger" is a catalog
lookup rather than a store lookup. That is already how everything works — reads
go through the database, never by guessing a path.

## Closing the epic — 2026-08-11

The identity model and both readers are done and merged. One child remains open.

| child    | state    |                                                              |
| -------- | -------- | ------------------------------------------------------------ |
| rom-goi7 | closed   | `canonical_sha1` + `encoding` on `roms`, unique on canonical |
| rom-pohn | closed   | zip identified by its member                                 |
| rom-185c | closed   | chd identified from its track data                           |
| rom-e8h9 | **open** | materialization converts between encodings                   |

**What holds now.** A rom converges to one store entry whatever its encoding: a
zipped and an unzipped copy of _Ordyne (USA)_ produce one row and one blob, and a
chd stores compressed while identifying on the track data Redump publishes.
Measured: 8 real psx discs went from 0 to 6 identified, and NES from 10/937 to
917/937 once the collection was unheadered.

**Why rom-e8h9 is left.** Converting on the way out needs a target to declare
what it can read, per system — and nothing declares anything yet. Building the
conversion first would mean inventing that vocabulary inside the projection,
which is where it least belongs. It is a real piece of work, not a loose end:
the staging tree from rom-9t39 is already the seam it slots into.

Until then every target gets what the store holds, which is correct for the
current fleet — the roms are stored raw, and everything reads raw.
