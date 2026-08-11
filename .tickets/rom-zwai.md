---
id: rom-zwai
status: closed
deps: [rom-cuah, rom-8p8b, rom-kvn7, rom-p3h5]
links: []
created: 2026-08-11T04:26:30Z
type: task
priority: 0
assignee: Shane Keulen
tags: [cli]
---

# Prove the whole chain against real files and the shipped DATs

Every demonstration so far has been either a two-file fixture or a DAT with its header hand-edited. Nothing has been shown working against the real collection with the catalog we actually ship. Until that happens the slice is not delivered.

This is the acceptance ticket for rom-cuah, rom-29sa, rom-kvn7, rom-22u0 and rom-vjxu: it is done when they are, and it is what proves it.

## Design

Import several real systems from /Volumes/sync/rp5-backup-roms into a scratch store and database under /private/tmp, using the bundled dats/ directory with no edits. Nothing written to the NAS, nothing in ~/.romserve.

Pick systems that fit the disk: pcengine (37MB), mastersystem (25MB), gb (111MB), nes (197MB). nes is deliberate — it is the system that matches at 1.1% today, so it exercises the fallback path as well as the DAT path.

Then build a real collection over them and project it, virtual and materialized.

## Acceptance Criteria

- Every scanned file has a roms row with the right system, whether or not a DAT knew it
- Titles come from the DATs where the DATs know them
- A dry run prints real sizes and real canonical names
- A materialized projection puts real bytes under those names on a scratch target
- A rerun writes nothing; narrowing the query removes files
- Numbers recorded in the ticket: per system, files scanned, rows written, titles from DAT vs filename

## Proven — 2026-08-11

Real files from `/Volumes/sync/rp5-backup-roms`, the DATs we ship with no edits,
a scratch store and database under `/private/tmp`. Nothing written to the NAS,
`~/.romserve` untouched.

### Import

Four directories imported, `--system` never passed — the directory name was the
default and the DATs overrode it where they disagreed.

| system       | roms | titled from a DAT |  size |
|--------------|------|-------------------|-------|
| gb           |  554 |               551 | 109MB |
| gbc          |  491 |               488 | 627MB |
| mastersystem |  123 |               113 |  23MB |
| pcengine     |   95 |                94 |  37MB |
| gamegear     |    6 |                 6 |   1MB |
| **total**    | 1269 |              1252 | 799MB |

**No `--system gamegear` was given.** Six files sat in `mastersystem/`; the DATs
identified them as Game Gear and they were filed as `gamegear`. That is the
DAT-first resolution from rom-cuah doing real work on real files.

17 files reached `import_review` — the ones no DAT knows.

### Projection

One collection over three systems, top-12 per system, `sanitize: fat32`, and a
`systemAliases` entry putting pcengine under `TurboGrafx16/`.

```
dry run       36 file(s), 22.0 MiB across 3 folder(s); 36 game(s) resolved
              …and wrote nothing
materialize   36 written, 0 unchanged, 0 removed
rerun          0 written, 36 unchanged, 0 removed
narrow to 4    0 written, 12 unchanged, 24 removed  → 12 files left on the card
```

The same query as a virtual collection, changing only `materialization`:

```
shelf/  36 symlinks, 0 regular files
card/    0 symlinks, 37 regular files   (36 roms + .romserve-projection)
```

Names are what No-Intro publishes — `Mick & Mack as the Global Gladiators (USA)
(Proto)`, `Chase H.Q. - Secret Police (USA) (SGB Enhanced) (GB Compatible)` —
and the folder is `TurboGrafx16/` because the layout said so.

### What is still not right

- **nes matches at 1.1%** and was deliberately left that way: rom-22u0 records
  why matching a headered file against a headerless DAT entry was rejected.
- **psx and pcenginecd match at 0%** — chd containers, rom-185c.
- Neither was imported here; both are unchanged by this ticket.
