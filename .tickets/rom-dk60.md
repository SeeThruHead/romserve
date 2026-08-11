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

