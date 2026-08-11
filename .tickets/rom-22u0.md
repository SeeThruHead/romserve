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

