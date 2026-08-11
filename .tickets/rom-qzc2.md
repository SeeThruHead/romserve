---
id: rom-qzc2
status: open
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
