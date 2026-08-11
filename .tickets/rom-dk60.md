---
id: rom-dk60
status: open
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
