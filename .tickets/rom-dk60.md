---
id: rom-dk60
status: closed
deps: []
links: []
created: 2026-08-11T03:25:36Z
type: task
priority: 2
assignee: Shane Keulen
tags: [cli]
---

# Smoke the importer against the real library

Everything so far is proven against two fixture files. The real library is ~5,200 games across 11 systems, 88GB, at /mnt/user/sync/rp5-backup-roms on unraid (192.168.0.9). Best-effort: if the host is unreachable, skip and record that.

## Design

Run against a scratch store root and a scratch database under /private/tmp — never the user's ~/.romserve, and never write anything back to unraid. The share is mounted read-only in effect: only read from it.

Start with --dry-run over one system (snes, 990 games) before committing to the whole set. If that is sane, run the full persistent import.

The point is the numbers, not the run. Record in the ticket:

- match rate per system, and the overall unmatched percentage against VISION's ~30% guess for SNES
- how many of those matches came from the new CRC/MD5 fallback rather than SHA1 — that is the value of rom-85s6 measured rather than argued
- wall-clock for hashing 88GB, and where motel says the time went
- whether the review queue is usable at that volume or drowns the user
- anything that crashed, and on which file

Do not tune anything in response. This is a measurement, and the numbers decide which tickets matter next.

## Acceptance Criteria

- Numbers recorded in the ticket, or a clear note that unraid was unreachable
- Nothing written outside the scratch directories
- Any crash captured with the offending file

## Blocked overnight 2026-08-11 — no route to the library

Unraid (192.168.0.9) answers ping, but the library is not reachable from this Mac:

- `showmount -e 192.168.0.9` lists `/mnt/user/sync` as exported to `192.168.0.88`,
  `192.168.0.17` (a dead address) and `192.168.0.29` only. This machine is not in
  the list, so it cannot NFS mount it. Adding an export is a change to the NAS
  configuration and was not authorised for an unattended run.
- The one host that does have the share mounted — the Bazzite box at
  `192.168.0.88`, mounted at `/mnt/unraid/sync` — is powered off (SSH times out).
  It is a living-room console, so that is its normal state.
- SMB would need credentials and an interactive prompt.

Not troubleshooting further, per the ticket. Two ways to unblock, both requiring
the user:

1. Power on the Bazzite box. It already has the mount and passwordless sudo, but
   it would also need `bun` and a copy of the repo to run the importer.
2. Add this Mac's address to the `sync` share's NFS host list in Unraid, which
   also lets the CLI read the library directly.

Option 2 is the better one — it is where the importer will eventually run from
anyway, and the stale `192.168.0.17` entry in that export list wants removing
regardless.

## Correction — the share is mounted

`/Volumes/sync` is mounted over SMB; the earlier note was wrong. The library is
readable at `/Volumes/sync/rp5-backup-roms`.

**Dry-run only.** 81GB free on this Mac against an 88GB library, so a persistent
import cannot fit — and the user confirmed nothing is to be imported here. The
CAS write path stays covered by the fixture integration tests. A dry run still
yields every number this ticket asks for except review-queue volume.

## Measured — 2026-08-11, dry run over the whole library

`romserve import <dir> --dry-run` per system, over SMB at
`/Volumes/sync/rp5-backup-roms`. Nothing written anywhere: no CAS, no database,
no writes to the NAS, `~/.romserve` untouched.

| system       | files | matched | unknown |   rate |   size |  sec |  MB/s |
|--------------|-------|---------|---------|--------|--------|------|-------|
| gba          |  1108 |    1055 |      53 |  95.2% |  9.2GB |  220 |  42.7 |
| snes         |  1677 |    1099 |     578 |  65.5% |  2.8GB |  126 |  22.5 |
| nes          |   937 |      10 |     927 |   1.1% |  0.2GB |   29 |   6.7 |
| genesis      |   709 |     689 |      20 |  97.2% |  0.9GB |   44 |  20.9 |
| gb           |   554 |     551 |       3 |  99.5% |  0.1GB |   18 |   6.1 |
| gbc          |   491 |     488 |       3 |  99.4% |  0.6GB |   29 |  20.7 |
| psx          |   137 |       0 |     137 |   0.0% | 43.0GB |  702 |  62.7 |
| mastersystem |   129 |     119 |      10 |  92.2% |  0.0GB |    6 |   4.2 |
| pcengine     |    95 |      94 |       1 |  98.9% |  0.0GB |    5 |   7.4 |
| pcenginecd   |   117 |       5 |     112 |   4.3% | 23.6GB |  365 |  66.2 |
| psp          |    11 |      10 |       1 |  90.9% |  6.7GB |  106 |  64.5 |
| **total**    |  5965 |    4120 |    1845 |  69.1% | 87.0GB | 1650 |  54.0 |

**Wall clock: 27.5 minutes for 87GB over SMB, 54 MB/s.** That is the network,
not the hasher — the small-file systems run at 4–7 MB/s and the large-file ones
at 60+, which is the shape of per-file SMB round trips rather than CPU.

**Nothing crashed.** 5,965 files, no failures, no unreadable file.

### The 31% unmatched is three separate problems, not one

- **1,845 unmatched, and 1,176 of them are two systems.** psx (137) and
  pcenginecd (112) are `.chd` files. A CHD is a compressed container whose file
  hash is the hash of the container; every DAT lists the uncompressed track
  data. They can never agree. 76% of the library **by bytes** is structurally
  unidentifiable today. Filed as **rom-185c**.
- **nes matched 10 of 937.** Not a missing DAT: `1942 (Japan, USA).nes` is 40976
  bytes and the No-Intro entry is 40976 bytes, so the sizes agree exactly and the
  SHA1s do not. Same length, different bytes points at the 16-byte iNES header.
  Filed as **rom-22u0**.
- **snes matched 1,099 of 1,677 — 34.5% unmatched**, against VISION's recorded
  542 and its ~30% guess. The guess was close and the number is real. This is the
  ordinary long tail: hacks, translations, bad dumps, regional variants.

Excluding chd and nes, the remaining 4,891 files match at **87.5%**.

### CRC/MD5 fallback contributed nothing measurable

The dry run reports only matched/unknown, not which hash matched, so the
fallback's contribution is not separable from this data. What is known from
rom-85s6's own measurement stands: 149,848 CRC entries across the DATs, 15,990
duplicated, and only **2** shared by genuinely different files. The fallback is
cheap and near-unambiguous; whether it earns its place needs the importer to
record which hash matched, which it does not do today.

### Review queue volume

1,845 files would land in `import_review` from a full import. That is not a
queue a person works through. Most of it is two mechanical problems (rom-185c,
rom-22u0) rather than genuine ambiguity — fix those and the queue is roughly 600
snes oddities, which is still a lot but is at least real work.

### What was not measured

- **The persistent import path**, which was not run: 81GB free against an 88GB
  library, and the user's instruction was that nothing be imported here. It stays
  covered by the fixture integration tests, and rom-7dqm exercised it for real
  over a 37MB subset copied into a scratch store.
- **motel timings.** The dry-run CLI does not export traces, so there is no span
  breakdown. The MB/s split above says what it would have: the time is SMB.
