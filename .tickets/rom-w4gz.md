---
id: rom-w4gz
status: open
deps: [rom-i8jg, rom-hl2q]
links: []
created: 2026-08-15T22:14:52Z
type: task
priority: 1
assignee: Shane Keulen
parent: rom-7ma0
tags: [server, ops]
---

# Container image and Unraid deployment

Package romserve-server as a container and run it on Unraid (192.168.0.9) against the real library, so roms can be dropped into a share and imported for real.

## Design

Multi-stage build on the Bun image: install with a frozen lockfile, build, then a runtime stage carrying only what the server needs. The repo is a pnpm workspace with catalog: refs and strict hoisting rules (VISION 8), so the build must respect the workspace rather than copying one app's package.json.

chdman is a real runtime dependency — DiscExtractor shells out to it for CHD work — so it must be in the image. This is the one place the server needs a binary that is not JavaScript.

Volumes, all host-mounted so nothing lives in the container:

/data/store the CAS
/data/db the SQLite catalog
/watch the import watch folder
/config env

SQLite on a network filesystem is the trap here. The Unraid array is fine for the CAS (large blobs, write-once, content-addressed), but the catalog database must sit on local/cache storage, not on a share that could be reached over SMB/NFS — SQLite locking over a network filesystem corrupts. Pin the db path to cache and document it.

The container runs as a non-root uid that matches the Unraid share ownership, or every imported file lands unreadable.

Image should build for the architecture the Unraid box actually runs; verify rather than assume, and note that the Mac building it is arm64.

## Acceptance Criteria

- Image builds reproducibly from a clean checkout with a frozen lockfile
- chdman is present and DiscExtractor works inside the container
- Store, database, watch folder and config are all host-mounted volumes
- The catalog database is on cache/local storage, never on a network share
- Files written by the container are readable by the Unraid user
- Dropping a folder into the mounted watch share imports it end to end, with traces in Maple
- Container restarts cleanly with no data loss and no half-written projection

## Notes

**2026-08-15T22:20:53Z**

CORRECTION 2026-08-15 — supersedes the storage and host notes above.

SQLite lives on a mount in the container's /config folder. Exactly like Sonarr, Radarr and every other *arr. Nothing special. Disregard the earlier cache-vs-array warning.

Deployment host is an OPEN QUESTION, not a decision:

- Ubuntu host: already has the rom storage mounted, but is not the machine holding the disks
- Unraid: direct local disk access, has an SSD for docker

It must work over SMB either way, because the service is not necessarily on the same machine as the storage. Performance over SMB is the thing to measure before choosing — that measurement is part of this ticket.

Scope reminder: this service takes an input folder of roms, moves them into the content-addressed store, and creates symlinks or rsyncs files out. That is all it does today. Build it that simply.

**2026-08-15T23:17:06Z**

Dockerfile and deployment documentation added with frozen workspace install, chdman, non-root runtime, and /data/store /config /watch mounts. Root checks pass; Docker daemon and external deployment verification unavailable.
