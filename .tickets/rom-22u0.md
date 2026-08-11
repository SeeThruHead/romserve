---
id: rom-22u0
status: open
deps: []
links: []
created: 2026-08-11T04:09:22Z
type: task
priority: 2
assignee: Shane Keulen
tags: [core]
---

# NES roms match at 1.1% despite the DAT holding the games

Measured in rom-dk60: nes matched 10 of 937.

Spot check — '1942 (Japan, USA).nes' is 40976 bytes and the No-Intro entry '1942 (Japan, USA) (En)' is also 40976 bytes, so the sizes agree exactly while the SHA1s do not (local dfb068f7…, DAT 1fc8410c…). Same length, different bytes, which points at the 16-byte iNES header rather than the ROM data: mapper and flag bytes differ between dumps of the same game.

Worth knowing before anyone concludes the NES DAT is missing or the hasher is broken. Neither is true.

## Design

Confirm the hypothesis first: diff the first 16 bytes of a local file against a DAT entry that matches on size. If only the header differs, the fix is a headerless hash — hash from byte 16 on for .nes and index the DAT the same way — which is what every NES tool does.

Do not special-case it in the hasher. Identification is the DAT layer's problem: a rom may have more than one hash depending on how the format is read.

## Acceptance Criteria

- The header hypothesis confirmed or refuted with bytes, not reasoning
- If confirmed, nes match rate measured after headerless matching

## Hypothesis confirmed, and the obvious fix rejected — 2026-08-11

**The header is the cause.** Sampled 40 random files from the real NES set
against the shipped No-Intro DAT:

```
headered (NES\x1a magic)  40 / 40
matched on whole file       1
matched on the body          39
matched on neither           0
```

The DAT hashes the cartridge data; the collection is headered. That is why NES
identifies at 1.1%.

**Matching a headered file against a headerless DAT entry was implemented, then
reverted.** It raised NES from 10/937 to 917/937, and it is still wrong:

> the identity we match on is not the identity we store.

The CAS is keyed by the SHA1 of the file we hold. Identifying by the body hash
attaches a canonical name — and, transitively, everything the DAT knows — to
bytes we do not have. A headered and a headerless dump of the same game collapse
onto one DAT entry while remaining two distinct blobs in the store. That is the
exact confusion content-addressing exists to prevent, and no downstream consumer
could tell the difference afterwards.

**Two acceptable routes**, both of which keep one file, one hash, one identity:

1. Replace the NES set with a headerless one, so what we store is what No-Intro
   published.
2. Strip the header at import as a declared conversion, so the blob written to
   the CAS _is_ the canonical dump and its hash is the DAT's hash. Its provenance
   is then recorded — the file we ingested is not the file we stored, and that
   has to be visible rather than silent.

Route 2 is the one that generalises: the same shape covers `cue+bin → chd` and
zip-at-import, and it is a conversion, which is already a concept the layout
understands. It also makes rom-185c tractable for the same reason.

Neither is done here. This ticket stays open for whichever the user picks.
