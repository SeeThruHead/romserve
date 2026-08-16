# RomServe

Radarr/Sonarr for retro games. Self-hosted web app that manages your entire retro gaming life — ROMs, saves, firmware, devices, SD cards — across every way of playing.

## Table of Contents

1. [Problem & Philosophy](#1-problem--philosophy)
2. [Core Concepts](#2-core-concepts) — Store, Library, Smart Collections, Targets
3. [Features](#3-features) — ROM management, curation, multi-device, saves, plugins
4. [Technical Stack](#4-technical-stack) — Effect v4, Bun, React, Mantine, Vite
5. [Architecture](#5-architecture) — Modular monolith, orchestrators, domain boundaries
6. [API & Integration](#6-api--integration) — HttpApi, OpenAPI, CLI, SDK
7. [Frontend](#7-frontend) — SPA, Atom, design system, 3-layer components
8. [Testing](#8-testing) — Vitest, Storybook-as-tests
9. [Data Model](#9-data-model) — SQLite schema, content store layout
10. [Target Profiles](#10-target-profiles) — declarative user-editable profiles
11. [DAT Strategy](#11-dat-strategy) — canonical bundle, conflict handling
12. [Effect-First Policy](#12-effect-first-policy) — Schema everywhere, Services everywhere
13. [Package Convention](#13-package-convention) — per-package README as public API
14. [Landscape & Decisions](#14-landscape--decisions) — Competitors, framework choices
15. [Design Phase](#15-design-phase) — Week 1 plan
16. [Not Building Yet](#16-not-building-yet)

---

## 1. Problem & Philosophy

### The Problem

You have 15+ devices that play retro games. Each has different folder layouts, different format requirements, different SD cards that corrupt, different firmware versions. Your saves are scattered. You don't know what you've played. Your EverDrive SD card corrupted a year ago and you haven't touched it since. You want to just play games but you spend all your time managing files.

### Philosophy

- **Radarr/Sonarr model**: You say "I want this game." RomServe finds it, downloads it, organizes it, and delivers it to all your devices. The user never needs to know about DAT files, No-Intro, Redump, or any of the ROM management ecosystem.
- **Devices fade into the background**: Pick up any device, hit sync, play. You never think about which device has which ROM, which one has your latest save, or what format it needs. ROMs, saves, box art, artwork — all handled seamlessly underneath.
- **Modular targets**: Support people who only use MiSTer, or only Android, or only Analog Pocket. Everything is optional.
- **Accessible**: Someone who just wants to search for a game, add it, and have it show up on their one device — that should work. No 350TB NAS required.
- **Single deployable**: One Docker container to your homelab.
- **PWA**: Full experience on phone, works offline.
- **API-first**: Public API with OpenAPI spec. CLI and SDK as first-class artifacts. AI agents can automate everything.

---

## 2. Core Concepts

```
Store (all ROMs, deduped by hash)
  └→ Library (your personal collection, ratings, play status)
       └→ Smart Collections (query + layout → a folder)
```

**There are no devices in this system. There are folders that answer queries.**

RomServe has no device registry, no capability table, no per-console model, and no notion that an EverDrive 64 plays N64 games. `system` is a column on `roms`; restricting a collection to N64 is an enum match, the same operation as restricting it to `rating > 7`. If you are building a folder for an N64 flash cart, you know it is an N64 flash cart — you write that clause. The system does not need to know why.

This is the central simplification. Everything that looked like it needed a device concept turned out to be either a query the user writes, or a layout the folder declares.

### Store

### One rom, one store entry — whatever the encoding

**A rom always converges to a single store entry, regardless of how it is stored
on disk.** A CHD and the `cue+bin` it was made from are the same game; a zipped
and an unzipped copy are the same game; a headered and a headerless NES dump are
the same game. Each pair is one entry, not two.

It does **not** mean the store is keyed by game identity. Addressing and identity
are separate mechanisms, and conflating them is what makes this look hard:

- **The store addresses bytes.** `path = sha1(contents)`, always. A blob is
  verifiable by rehashing it and deduplication is automatic — give that up and
  integrity needs a second hash held somewhere else just to check a file.
- **The catalog owns identity.** Each rom records its canonical hash (what the
  DAT publishes), the hash of the blob actually stored, and that blob's encoding.
  A unique constraint on the canonical hash is what makes one game one entry.

A second encoding of a game already held is a no-op at import; it becomes a
replace only when the preferred encoding changes. For a rom stored raw the two
hashes are the same value — every cart system today — and they diverge only where
the stored form is an encoding of the canonical one.

The alternative was letting the encoding decide identity, which produces a store
where the same game appears two or three times depending on how it arrived, and
where a query for "every Mega Man" silently returns duplicates.

Consequences worth stating:

- **Identification happens against the canonical form.** A container is opened
  and its contents hashed, and that hash is the rom's identity — the encoding is
  an implementation detail of storage.
- **Materialization may convert.** A device that wants CHD gets CHD; one that
  wants `cue+bin` gets that; the conversion happens while the staging tree is
  built, as format conversion already does.
- **Virtual projection can only serve what is held.** A symlink cannot
  decompress. A virtual target needing an encoding we do not hold is a real
  constraint, not a bug, and the honest answer is to hold that encoding.
- **Normalising the file on disk is also a valid answer**, and is what was done
  for the NES set: the headers were stripped so that what is stored _is_ the
  canonical dump. It costs nothing at read time and needs no special case
  anywhere. Prefer it when the conversion is lossless and the canonical form is
  the one you want on disk anyway.

**Which encoding to store is decided by the virtual targets.** Materialization
can convert to whatever a device wants; virtualization cannot, because a symlink
cannot decompress. So the stored encoding has to be one that _every_ virtual
target can read, and within that constraint the smallest one wins.

Zip is the ordinary case: most emulators read zipped roms directly, so if every
virtual target does, storing zipped costs nothing and saves a lot. CHD is the
same question asked of disc images. Neither is a property of the game — both are
encodings of one store entry.

**Encoding support is per system as well as per target.** A target may read
zipped carts for one console and refuse them for another, so "does this target
support zip" is not a single boolean — it is a property of the pair. Targets
declare what they can read, per system, and the tool derives the rest.

**The store's encoding is the user's choice, and the tool never changes it on
its own.** The default is compressed, because it is right for nearly every
fleet. When a target cannot read what is stored, romserve says so — naming the
target, the system and the encoding — and leaves the decision alone. Silently
re-encoding a library because one device disagreed is not a thing it does.

Because targets declare their support, this is a check rather than a
documentation note: the conflict is computed from the fleet, not guessed at by
the user reading a README.

Content-addressable store, SHA1-sharded (`store/ab/abcdef...`). **CAS is the only storage model** — for ROMs _and_ saves. Every blob (ROM, save file, save state) is addressed by its hash. No duplication. No per-system directories on disk. The filesystem layout users see on their devices is a **projection** generated at delivery time (symlinks or copies into a target's layout). The Store is the source of truth; everything else is a view.

### Library

Your personal collection within the Store. Games you own, have played, want to play, have rated. Tracks your relationship with each game: favorited, thumbs-down'd, finished, currently playing, abandoned.

### Smart Collections

A Smart Collection is the system's one composite entity:

```
Smart Collection = query + layout + path + materialization
```

- **query** — which ROMs (composable, see below)
- **layout** — what the files are named and where they sit inside the folder
- **path** — which folder to write
- **materialization** — symlinks or real copies

That is the entire model. A collection is a folder that answers a query. Examples of the query half:

- "All GBA platformers rated above 7"
- "Top 100 SNES games"
- "Games I've favorited"
- "N64, top 150 by rating, that fits in 60GB"

Smart Collections are live — they re-resolve as the store and library change. Resolution runs server-side against SQLite; the frontend sends a definition, the server returns a resolved game list.

#### Queries compose; there is only one kind

A query's candidate pool is either the store or **another collection**. There is no separate species of query for device capability, for taste, or for size — those are usage patterns, not types. Modeling them as distinct concepts would buy nothing and cost a type distinction at every boundary.

Composition makes the interesting cases fall out with no new features:

- **Partitioning** — "512GB of ROMs across two 256GB cards" is two collections, the second saying _"…and not in collection A"_.
- **Shared narrowing** — an "N64, no sports" collection used as the base for two differently-curated cards.
- **Layered curation** — "best rated" → "cart systems only" → "fits 512MB" is three levels, and there is no reason to cap it.

Nesting is arbitrary depth, guarded by cycle detection. (An earlier draft capped inheritance at two levels; once composition is the primitive, any cap is arbitrary.)

#### Resolution is a pure function

Same inputs, same output, always. Randomized selection — "surprise me with 15 games, but keep my favorites pinned" — is achieved by taking a **seed as an input**, not by resolution being impure. Rotating the shuffle means changing the seed. The seed is persisted per collection so that a projection interrupted halfway does not reshuffle on retry.

#### Weighting System

For size-constrained collections, weighted selection:

1. **Favorites / thumbs-up**: Highest priority, always included
2. **Currently playing**: Always included
3. **User preferences**: "I really like platformers", "I care about GBA more than PC Engine"
4. **Ratings**: External ratings (IGDB, MobyGames) as baseline
5. **System priority**: per-collection system weights
6. **Genre priority**: "Platformers > RPGs > Puzzle > Everything else"
7. **Fill**: After priorities satisfied, fill remaining space with a balanced mix

Size fitting is a query operator (`fit(bytes)`), not a property of a device.

#### Pre-baked queries are seed data, not a concept

RomServe ships starter collections — "MiSTer", "Analog Pocket", "EverDrive 64" — as ordinary seed rows with a sensible query and layout already filled in. They are editable, forkable, and deletable like anything the user writes. They are a convenience, not a class of object, and nothing in the code branches on them.

#### Weighting System

For size-constrained targets (SD cards), Smart Collections use weighted selection:

1. **Favorites / thumbs-up**: Highest priority, always included
2. **Currently playing**: Always included
3. **User preferences**: "I really like platformers", "I care about GBA more than PC Engine"
4. **Ratings**: External ratings (IGDB, MobyGames) as baseline
5. **System priority**: Per-target system weights ("lots of SNES RPGs, some GB, minimal PCE")
6. **Genre priority**: "Platformers > RPGs > Puzzle > Everything else"
7. **Fill**: After priorities satisfied, fill remaining space with a balanced mix

### Layout

The other half of a collection. Selection answers _which games_; layout answers _what bytes go where_ — `folderTemplate`, `filenameTemplate`, ordinal folders, sidecar files, format conversion. These are different verbs over different domains: you cannot express `/Assets/snes/common/{title}.sfc` as a query, and you cannot express `rating > 7` as a path.

The pipeline is always:

```
query → games → layout → files → writer
```

See [Layout](#10-layout) for the document shape.

#### Materialization, not transport

RomServe does not know or care how a folder reaches a device. It writes a projection to a **path**; whether that path is a local directory, a Samba export, a mounted SD card, or a SyncThing folder is the operating system's concern. There is no delivery-method enum, no per-protocol code path, no transport plugins.

The only axis that changes RomServe's behavior is **materialization**:

| Mode           | What is written                  | Cost        | Reconcile via | Used for                                                             |
| -------------- | -------------------------------- | ----------- | ------------- | -------------------------------------------------------------------- |
| `virtual`      | Symlinks pointing into the CAS   | ~6.5µs/file | `readlink`    | SMB shares, local frontends, anything on the server's own filesystem |
| `materialized` | Real files copied out of the CAS | I/O bound   | `rsync`       | SD cards, EverDrives, GDEMU, anything physically removable           |

Both modes are driven by the _same_ Smart Collection and the _same_ writer interface (see `ProjectionWriter` in `packages/targets`). Selection logic never learns which mode it's feeding.

**Virtual delivery over SMB needs no userspace filesystem.** Samba resolves symlinks server-side when configured with `follow symlinks = yes`, `wide links = yes`, and `unix extensions = no` — the client sees ordinary files and never knows a link was involved. Because `wide links` allows reads through links pointing anywhere the Samba user can reach, the projection should be a dedicated export.

#### Materialized delivery is a staging tree plus `rsync`

A materialized target is the virtual projection, copied. Build the named tree first — hard links into the CAS where the staging directory shares a filesystem with it, symlinks otherwise — then hand it to `rsync`:

```
rsync -aL --delete --modify-window=2 staging/ /mnt/pocket-sd/
```

The staging tree exists because **`rsync` cannot rename**. Our source is `store/ab/abcdef…` and the destination needs `snes/Chrono Trigger.sfc`; `--files-from` preserves relative paths rather than remapping them, so the only way to express the rename is a tree that already carries the right names. That tree costs ~1.3s per 200k entries and no disk space.

Everything else comes free: `rsync` compares size and mtime, so no manifest is needed to detect staleness; `--delete` prunes; partial transfers resume. Two flags matter — `--modify-window=2` because FAT32 stores mtimes at 2-second granularity and without it every run re-copies the entire card, and `--delete` needs a guard so a missing mount cannot empty the wrong directory.

Format conversion (`cue+bin → chd`, zip-at-export) happens while building the staging tree, not during the copy.

**Projections are always per-file, never per-folder.** The CAS is sharded by hash (`store/ab/abcdef…`), so there is no per-system directory to link at; and a Smart Collection is by definition a subset, so a folder link would deliver everything and defeat the query. Per-file links are also what makes renaming free: a blob has no name, so the link name _is_ the filename, and renaming a game relinks one entry without moving a byte.

---

## 3. Features

### 3.1 ROM Management (Build First)

The foundation — everything else depends on it.

- **Content-addressable store**: SHA1-sharded blob store. ROMs and saves share one CAS. SQLite tables distinguish blob kinds.
- **Import**: Point at a directory → files hashed into the CAS, matched against DATs, sorted into two buckets (matched / unmatched — see below). Matched files go straight into the catalog; unmatched files land in a review queue with inferred tag proposals so the user can confirm, edit, or tag from scratch.
- **Search & Add**: Search your catalog, or search via external Indexer plugin
- **Catalog**: SQLite with full game metadata — system, region, languages, year, genres, ratings
- **System compatibility matrix**: Each ROM knows which targets can deliver it (derived from target profiles, not hardcoded)
- **Browse by system**: The web app ships a file-browser view that projects the flat CAS into per-system, per-region views — the browser _is_ the user-facing filesystem. Users never see the sharded layout.
- **Multi-file games**: disc sets (cue+bin+sub) are either stored as CHD, or stored as individual blobs with a rewritten cue sheet generated at delivery time.

#### Import flow: matched / unmatched

DAT coverage excludes hacks, translations, most homebrew, bad dumps, prototypes, and anything post-release. Real-world libraries are ~30% unmatched on systems like SNES (542 / 1677 unmatched in one test import, nearly all legitimately outside no-intro's scope). "Match or reject" throws away too much; "match or silently accept" means unmatched files become untagged blobs you can't find again. We split the middle.

Every file lands in one of two buckets:

1. **Matched.** SHA1 hits a DAT row. System, region, language, revision, canonical title — all known. File moves into the CAS; a `rom` row is created with `game_id` set and DAT-derived tags attached.

2. **Unmatched (review queue).** No DAT match. The file is hashed into the CAS eagerly — we read the bytes to hash them anyway, and storage is cheap. A review queue entry is created with the source path and a (possibly empty) set of proposed tags from context inference: parent folder, filename patterns, no-intro naming conventions. Examples: `4 - HACKS & TRANSLATIONS/Kaizo/…` → `source:romhack`, filenames ending `[b]` → `quality:bad-dump`, `homebrew` folder → `source:homebrew`. When inference has nothing to offer (bare SHA1, unnamed folder, ambiguous filename), the proposed set is empty and the user fills it in from scratch. No `rom` row is created until the user confirms. Confirmations become training data for the inference rules.

#### Tags

Tags are first-class and namespace-prefixed to keep the vocabulary self-documenting:

- `source:*` — `source:no-intro`, `source:redump`, `source:romhack`, `source:homebrew`, `source:translation`, `source:prototype`
- `region:*`, `lang:*`, `revision:*` — on matched ROMs, derived from the DAT; on unmatched, user- or inference-supplied
- `quality:*` — `quality:bad-dump`, `quality:verified`, `quality:overdump`
- `genre:*`, `franchise:*`, `composer:*` — game-level, usually from external metadata
- `collection:*` — user-defined groupings (`collection:favorites`, `collection:to-play`)

Tags split across two tables: `rom_tags` (per-blob: region, language, source, quality) and `game_tags` (per-game concept: genre, franchise, era). Smart Collections query against both.

#### Indexer Plugin (Downloading is External)

**RomServe itself does not download ROMs.** This is intentional for legal reasons.

Downloading is handled by a separate **Indexer plugin** in its own repo (GitLab/Codeberg, not GitHub). It works like **SABnzbd to Radarr/Sonarr**: the Indexer fetches files to a shared complete-dir on disk; RomServe post-processes what lands there.

```
Plugin API:
  fetch(descriptor)         → job_id | not_available
  status(job_id)            → queued | downloading(progress) | complete(path) | failed
  (optional) webhook to RomServe on state change

  descriptor: { system, title, region, revision?, filename? }
```

Flow:

1. User's smart queries define what ROMs they want to serve.
2. RomServe diffs the want-list against the CAS → list of **missing ROMs** (expected SHA1 known from DAT data).
3. RomServe calls `fetch(descriptor)` for each missing ROM. The Indexer queues the download, writes to the shared complete-dir when finished.
4. RomServe learns the download is complete — either via webhook from the Indexer, or by polling `status(job_id)`, or by watching the complete-dir directly. Whichever is simplest for the Indexer implementer; we support all three.
5. RomServe imports the finished file: hash it, match against DATs, verify the hash matches the expected SHA1, move into the CAS, update the catalog. Mismatch = reject, don't import.

The Indexer knows nothing about hashes as identity — it takes a human descriptor and produces a file on disk. Verification is RomServe's job (it's hashing for CAS anyway). The Indexer also knows nothing about smart queries, targets, regions, languages, DATs, or selection. All of that lives in RomServe.

From the user's perspective it's seamless — add a game, it appears. But the core project has zero downloading code.

### 3.2 Game Curation & Discovery

- **Canonical identity**: a ROM's identity is its **SHA1 hash**. A "game" is just a grouping over hashes (Link to the Past USA, Europe, and Japan are all the same game). The grouping lives in our `games` table; external metadata sources (IGDB, MobyGames, DAT parent/clone data) populate display names, box art, and genre for that row but are **not the identity**. If IGDB disappears tomorrow, nothing breaks — we still have hashes and game groupings. **DAT header names and No-Intro internal labels are not user-facing**; they're matching plumbing only.
- **Thumbs up / down**: Promotes to or removes from library
- **Ratings**: Auto-fetched from IGDB/MobyGames on import
- **Metadata + box art**: Library view with poster cards like Sonarr/Radarr
- **Play tracking**: Currently playing, finished, abandoned
- **Search**: Full-text search on backend, saved searches become smart collections

### 3.3 Multi-Device Serving

Every device gets games in its own format and directory layout. See [Target Profiles](#10-target-profiles) for how delivery is configured.

#### Filenames are per-target, not DAT-derived

Each target profile declares a `filenameTemplate` (e.g. `{title}.{ext}`). Nothing ROMs are named on disk comes from No-Intro's internal labels. To keep things simple we'll likely converge on **one filename scheme across all targets** per user, unless a specific device requires something different.

#### Rename-in-lockstep invariant

Saves reference games by `game_id`, not by filename. When a canonical name changes — user edit, metadata refresh, scheme change — the next sync re-lays the ROM _and_ its save files under the new name together, so emulators that look up `Zelda.srm` next to `Zelda.sfc` keep working. If a ROM file's name changes on a device, its save file's name changes in the same sync.

An open question for build time: do we **lock the filename per (target, game) after first delivery** to prevent any drift? Simpler, but means metadata corrections don't propagate. Decide during build.

### 3.4 Sync: Two Protocols

Sync has two very different problems. ROMs are append-only and read-only on devices (no conflict possible). Saves are write-heavy, must preserve history, and can diverge across devices. One protocol cannot serve both.

#### ROMs: whatever moves a folder

ROMs are append-only and read-only on devices, so they need no protocol of their own. RomServe writes a projection folder containing exactly the target's collection; getting that folder to the device is the OS's job — a Samba export, a SyncThing folder, an rsync job, a mounted SD card.

- Devices are **read-only** for ROMs: no write-back, no conflict
- No file duplication on the server — consumers see projections, real blobs live in the CAS
- **No ignore-list management.** An earlier design had RomServe write a per-device `.stignore` equal to the inverse of that device's Smart Collection. That is redundant: if the projection folder contains exactly the collection, there is nothing to exclude. Expressing the same filter twice — once as a query, once as inverted ignore patterns — only creates drift.

SyncThing is the wrong tool for saves: silent last-write-wins destroys history. For saves we run our own protocol.

#### Saves: User-Initiated RomServe Sync Client

Saves sync through a dedicated RomServe client, **user-initiated** — not a background daemon.

- **User-initiated**: the device has a sync button. "What's on this disk right now? Upload it." No background process — iOS and Android make reliable background sync too painful.
- **Hash on push, not on idle**: the client hashes files only when the user clicks sync. No constant scanning.
- **Every upload preserves the file**: each save file (save RAM, save state, auto-save) is hashed and stored in the CAS. A new row is added to the `saves` table recording which game, which device it came from, what slot name it had, when it was written on-device, and when it was uploaded. Byte-identical uploads dedup naturally — same hash, no new blob.
- **Nothing is ever deleted or overwritten on the server.** The history is the backup.
- **Pull**: syncing to a device lays down the latest files RomServe knows about for that device.
- **No backup job, no "current vs. backup" split.** Every save ever seen is in the store; the most recent one per (game, device, slot) is what a device receives on pull.

### 3.5 SD Card Management

- Plug in SD card → web app detects it, shows what's on it
- One-click re-image: correct layout with your Smart Collection, sized to fit
- Incremental updates: add new games, remove finished/thumbs-downed
- Via web app on Mac: download SD card image
- Via phone PWA: manage SD card directly
- Text manifest on card: what was written and when
- If target needs zip format → zip at export time (never stored as zip)

### 3.6 Save Game Syncing

The goal: **devices fade into the background**. Turn on any device, hit sync, play. Your saves are there. You never think about which device has what.

#### The model

Save files — save RAM, save states, auto-save — are just files. Every time a device uploads one, we record which game it came from, which device, what slot name it had on that device, its on-device timestamp, and a pointer to the blob in the CAS. Rows are never mutated or deleted; that's how we get safety and history without a separate backup system.

#### Game-centric, not device-centric

The UI is organized around **games**. Open "Link to the Past" → see every save that exists for it. Click a slot → see every version ever uploaded for that slot, across every device. The device is a column, not the subject.

#### Saves are a DAG, not a log

Saves form a **version graph with parent pointers** — git for save files. Every save row records the save it descended from. Two saves sharing a parent are a branch. Nothing is ever overwritten, and no version has to be declared the loser.

**Parentage is known, not guessed.** Git tracks lineage because the client tracks HEAD. An emulator writes a `.srm` with no metadata at all — but RomServe knows what it _laid down on each device at the last sync_, so:

> the parent of an upload is the save that device was holding for that `(game, slot)` when it last synced

That requires no cooperation from the emulator, no timestamp comparison, and no reliance on auto-save ordering (users disable it, and RetroArch misorders states after a load — it was never a trustworthy lineage signal).

Sync semantics fall out of the graph:

| Situation                           | Meaning                            | Action                                         |
| ----------------------------------- | ---------------------------------- | ---------------------------------------------- |
| upload's parent == device's head    | linear progress                    | **fast-forward** — no conflict, nothing to ask |
| parent is an ancestor, not the head | two devices advanced independently | **branch** — keep both, surface in UI          |
| device pulls a different branch tip | user chose a line to continue      | **checkout** — that becomes the device's head  |

So the A → B, A → C case resolves itself: both devices pulled A, both wrote, both push with `parent = A`. The divergence is _detected structurally_ rather than inferred, and neither side is discarded. Reconciliation is deferred indefinitely — branches can sit unmerged forever at no cost.

**There is no merge.** Save files are opaque binaries; there is no three-way merge of a `.srm`. The available operations are branch, checkout, and abandon. The UI must not imply otherwise. What it _can_ do is name branches, so users see "Kefka run (Deck)" versus "Kefka run (Pocket)" instead of two hashes.

Recency survives only as a **display default** — "show me the tip of the most recently advanced branch" — never as a conflict-resolution rule.

#### Slot numbers are a rendering concern

Slot numbers on a device can be **renumbered** on delivery so save states appear in chronological order for RetroArch/MiSTer. The graph holds the truth; the number is a display artifact. Offered as an option — some users will want their numbers preserved.

#### Possible modes (decide later)

- **Incremental** (default): every save state kept, renumbered on delivery
- **Single-slot / Steam Cloud style**: one current save per game synced everywhere, older versions still in history for recovery

We'll shake out which of these to ship, and the exact sync UX, as we build. **The focus now is the CAS** — once blobs and the `saves` history table exist, the rest is UI and sync policy on top.

#### SRM ↔ RetroArch mapping

Battery saves for the same game live at different filenames on MiSTer vs. RetroArch. The catalog maps them to a canonical slot per system, so a save written on one restores correctly on the other.

### 3.7 Browser Play

- RetroArch WASM in the browser
- Continue with your same saves
- Save in browser → syncs back to all devices
- Zero setup, works from any device with a browser

### 3.8 Firmware Management

Manage firmware for all devices from one place:

- MiSTer FPGA (push over SSH), Analog Pocket (openFPGA cores)
- SuperNT / Mega SG (jailbreak firmware), EverDrives (OS updates)
- Video processors: Morph4K, OSSC Pro, RT5X
- Check for updates, download, deploy — one UI

### 3.9 Blockbuster Mode (Plugin)

Optional: "I rent 2 games per week"

- Server picks games based on ratings, genre preferences, what you haven't played
- Games delivered to all your targets, saves sync as you play
- End of period: games "go back" (removed from targets)
- Encourages playing instead of hoarding

### 3.10 "Just Released" Hype Mode (Plugin)

Play a game as though it just came out:

- Curated context: reviews, hype, community reaction from the era
- "This week, Final Fantasy VI just came out" — delivered to your devices with context

---

## 4. Technical Stack

| Concern    | Choice                                       |
| ---------- | -------------------------------------------- |
| Runtime    | Bun                                          |
| Framework  | Effect v4 (effect-smol)                      |
| API        | Effect HttpApi → auto-generated OpenAPI spec |
| Database   | SQLite via @effect/sql-sqlite-bun            |
| Frontend   | React + Mantine + Effect Atom                |
| Routing    | TanStack Router (type-safe, client-side)     |
| Bundler    | Vite                                         |
| Testing    | Vitest for everything (server + client)      |
| Components | Storybook 9 + @storybook/addon-vitest        |
| Monorepo   | Moon                                         |
| Deployment | Single Docker container                      |

**Reference**: effect-smol cloned at `docs/effect-smol/` in this repo.

---

## 5. Architecture

### A domain is a service with a public API

A domain owns data and a lifecycle, and must be liftable: deleted, rewritten in
another language, moved to another repo, or run as a separate process behind the
same API, with nothing else noticing. That is the only test that matters, and
everything below follows from it.

**A domain's service type is its contract.** There is no contracts package, no
shared vocabulary package, no SDK package. Everything is Effect, so the
orchestrator imports the domain, reads the service type, and that is the
agreement. Anything else is a second description of the same thing, kept in sync
by hand.

**Domains depend on nothing internal.** Not on each other, and not on a shared
package. A shared type is a shared model: the moment two domains import one, they
cannot be versioned, rewritten or deployed apart. Each declares its own `Sha1`,
its own `SystemSlug`. The duplication is the point — they are separate models
that happen to agree today.

**The orchestrator imports every domain and translates between them.** If the
store returns its `Sha1` and the catalog wants its own, the orchestrator converts
at the seam. That translation _is_ the orchestrator's job, and it is the only
place in the system that knows more than one model.

**A domain never exports a repository, a row schema, or a test helper.** Those
are how another module learns what tables you have, and a module whose tables are
public can never be reimplemented. Domains expose intent — verbs — not storage.
Migrations are the exception, because the shell owns the database lifecycle and
collects migrations from every domain to run them; knowing that a domain _has_
migrations is not knowing its schema.

**There are no events.** Nothing publishes or subscribes. The orchestrator is
allowed to call domains directly, so it does. If that ever changes — if one
domain must react to another without the orchestrator in the middle — the answer
is that each domain exports an SDK that encapsulates its own event shapes, and
the orchestrator still never learns them. Not a shared envelope package.

### The shell is the platform

Domains are pure Effect. Every capability that touches the outside world —
database, filesystem, HTTP, process spawning, message bus — is declared as a
service and provided by the shell as a Layer. A domain never constructs IO and
never imports `node:*` or a platform package.

A domain may declare whatever _shape_ of capability it needs. `ProjectionFs` is
batched rather than per-file because a 200k-entry projection cannot afford a
fiber per file, and that is the domain's call to make. What a filesystem _is_
remains the shell's.

### Modular Monolith

Domains are isolated packages. **No domain imports from or directly calls another domain.** Each exposes a public Service interface (Effect Schema + Service definition); consumers see only that.

- **Testability**: Each domain tested in isolation with mock layers
- **Replaceability**: Swap any domain's implementation without touching consumers
- **Future-proofing**: Any domain can be extracted into a separate process later — only its Service implementation moves (see "Future extraction" below)
- **Clear boundaries**: Services + Schema force explicit, typed contracts between domains

### Any module may move to another process at any time

This is a **standing assumption, not a future event.** Design every module as though it is about to be extracted into its own process — because it might be, without notice, and nothing in the design should have to change when it happens.

The consequences bind decisions made today:

- **Every value crossing a module boundary must survive serialisation.** That is why Schema is mandatory at boundaries rather than merely encouraged: a Schema type round-trips to JSON for free, so a local call and an RPC call carry the same payload.
- **No module may reach into another's tables**, however convenient the shared transaction makes it. A shared database is an implementation detail of running in one process today.
- **No module may depend on another module.** Anything genuinely shared is either platform (supplied by the shell) or vocabulary (see `packages/kernel`), and shared vocabulary is deliberately restricted to Schema types precisely because those are what survive a process boundary.
- **Orchestrators are the only code that touches several modules**, so extraction changes one Layer and nothing else.

If a change would be painful to unwind when a module moves out, that is the signal it is wrong now.

### Modules, shells, and platform

> A module contains everything it needs **except platform concerns**.

A module owns its domain logic, its schema, its repositories, its migrations, and — when it has one — its own RPC/HTTP/GraphQL endpoints. What it does _not_ own is anything about the process it happens to be running in.

**Platform concerns belong to the shell**: the database connection, telemetry, logging, authentication, and the mounting of HTTP/RPC handlers. A shell constructs these and injects them into the modules it mounts. A module _requires_ a `SqlClient` and a tracer; it must never construct one.

| Where                | What lives there                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `apps/*`             | **Shells.** Composition roots. Each is a deployable that mounts modules and supplies platform.                               |
| `packages/<domain>/` | **Modules.** Domain logic, schema, repositories, migrations, and their own endpoint definitions.                             |
| `packages/<shared>/` | Genuinely shared pieces — an RPC contract both a server app and a web app need, or infrastructure two shells actually share. |

Two rules keep this honest:

- **Do not extract shared infrastructure until it is actually shared.** If one shell needs SQLite and Redis and a particular auth scheme, that lives in that app. Extract only when a second shell needs the same thing — and then name the package for what it is (`packages/auth`, `packages/telemetry`), never a grab-bag `packages/platform`.
- **A module with its own endpoints does not need a separate "server" package.** Endpoints are defined by the module and mounted by the shell. A shared package is warranted only for something like an RPC _contract_ that a serving app and a calling app both import — apps cannot import each other, so that genuinely has to be a package.

### One client per deployable

**There is exactly one database client in a running process, constructed by the shell.**

Two clients means two connections. Against `:memory:` that is two entirely separate databases; against a file it is two connections contending on SQLite's write lock, with no transaction able to span them. A flow that writes to two domains atomically is impossible the moment a second client exists.

Repositories express this correctly by _requiring_ rather than providing:

```ts
static Default: Layer.Layer<GameRepository, never, SqlClient>
```

### Migrations

Each module exports its migrations **as data** — a plain record of id → Effect. The shell composes every module's record into a **single migrator** over a **single bookkeeping table**.

- **A migration touches exactly one module's tables.** A cross-module schema change is two migrations, not one. (The original `001_initial` created every table in the system — `smart_collections`, `targets`, `user_library`, `saves` — which made catalog the de facto owner of everything. It has been split.)
- **Migration ids are global, so each module owns a numeric block**: catalog `1000-1999`, collections `2000-2999`, library `3000-3999`, the next module takes `4000`. A single migrator requires globally unique ids; blocks give that without forcing modules to coordinate on every migration.
- **Cross-module foreign keys are avoided.** `user_library.game_id` no longer declares `REFERENCES games(id)`, because that would couple two modules at the schema level and make one un-extractable without the other.

### Telemetry

Tracing is not optional and not selective: **every distinct action is a span.** Effect provides it for free, so there is no reason to instrument only the parts that seem interesting.

- **`Effect.fn("domain/Service.method")` is the default** — a generator function wrapped in `Effect.fn` produces a span per call with no ceremony. Where a method is a pipeline rather than a generator, `Effect.withSpan` at the end of the pipe is the equivalent.
- **`Effect.annotateCurrentSpan`** decorates the span you are in — use it for a value discovered mid-function, like a result count.
- **`Effect.annotateSpans`** applies to _every_ span created downstream in that fiber. Use it once at flow entry so `collection.id` appears on everything beneath, rather than threading it through by hand.
- **Span names are `<domain>/<Service>.<method>`**, matching the Service keys already used for Context tags.
- **Never one span per item.** The projection writer processes up to 200k files; a span each would cost far more than the syscalls being measured. Instrument the operation and put counts on it as attributes (`projection.created`, `projection.unchanged`, `projection.removed`, `projection.failed`). ~1 span instead of 200,000, and every useful number survives.

The tracer, like the database client, is **supplied by the shell**. Domains require it and never construct one.

The CLI shell wires OpenTelemetry in `apps/cli/src/platform/telemetry.ts` via `@effect/opentelemetry`'s `NodeSdk`. Import the submodule (`@effect/opentelemetry/NodeSdk`), not the package barrel — the barrel pulls in `WebSdk`, which fails to resolve `@opentelemetry/sdk-trace-web` under Bun. Two env vars control it, and tracing is off unless one is set:

| Variable                      | Effect                                                      |
| ----------------------------- | ----------------------------------------------------------- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | batch-exports spans over OTLP/HTTP to `$ENDPOINT/v1/traces` |
| `ROMSERVE_TRACE_CONSOLE=1`    | prints spans to stdout                                      |
| `OTEL_SERVICE_NAME`           | service name, defaults to `romserve-cli`                    |

Run `motel` to view traces locally. A real `romserve-local import` emits, alongside the free `sql.execute` / `sql.transaction` / migrator spans: `catalog/DatCatalog.loadIndex` (`dat.systems`), `core/Hasher.hashFile` per file, `core/CasWriter.writeAll` (`cas.count`), `catalog/GameCatalog.persistImport` (`import.outcomes`, `import.matched`, `import.unmatched`), and the repository spans beneath it.

Note that `CasWriter.writeAll` is the traced unit and individual blob writes are not — deliberately, since that path can run to 200k items.

### Domain Boundaries

Each row is a package with a public Service (Effect Service + Schema-typed methods). Internals (repositories, queries, SQL) are private.

| Domain          | Owns                                          | Public Service                                                   |
| --------------- | --------------------------------------------- | ---------------------------------------------------------------- |
| **Store**       | CAS blobs, sharded writes, SHA1 verification  | `CasWriter`, `CasReader`                                         |
| **Catalog**     | Games, roms, tags, DAT data                   | `GameCatalog` (commands), `GameBrowser` (reads), `SystemCatalog` |
| **Library**     | User collection, play status, favorites       | `Library`                                                        |
| **Collections** | Smart collection definitions, resolver        | `SmartCollectionEngine`                                          |
| **Targets**     | Device profiles, delivery, sync orchestration | `TargetRegistry`, `TargetSync`                                   |
| **Saves**       | Save files, history, conflict resolution      | `SaveStore`, `SaveSync`                                          |
| **Firmware**    | Firmware sources, versions, deployment        | `FirmwareCatalog`, `FirmwareDeploy`                              |

### Coordination: Orchestrator, Not Event Bus

Cross-domain flows are composed by **top-level orchestrators** — Effect pipelines that call domain Services in sequence. There is no event bus, no outbox, no PubSub. The flow is the code:

```ts
// packages/workflows/ImportFlow.ts
const importDirectory = (path: string) =>
  Effect.gen(function*() {
    const files = yield* Scanner.list(path)
    const hashed = yield* Hasher.hashAll(files)
    const classified = yield* DatMatcher.classify(hashed) // Matched | Unmatched
    yield* CasWriter.writeAll(classified)
    yield* GameCatalog.persistImport(classified)
  }).pipe(sql.withTransaction)
```

**Why orchestrator over events**, given our actual flows (import, add game, sync target, save upload) are all linear and user-initiated:

- Flow is one pipeline to read, not N subscribers to trace
- Errors propagate through Effect's error channel; retry policy is one combinator away
- Atomicity across domains is a `sql.withTransaction` wrap — all domain repositories share the same `SqlClient`
- Testing a workflow is composing its Layer and invoking one function
- No replay, no dead-letter queues, no eventual-consistency debugging

**Domain isolation is preserved:** domains still do not import each other. Only orchestrators import from multiple domains. The orchestrator package is the single coupling point — by design.

Orchestrators live in `packages/workflows/`. Single-domain operations stay inside that domain's Service and are not orchestrators.

### Coordination Primitive: Isomorphism, Not Restraint

A common "modular monolith" framing restrains available coupling — no shared transactions between domains, eventual consistency internally, thin interfaces that mimic RPC — on the theory that pre-paying the distribution cost buys optionality. We take a different trade.

**Our rule: use the strongest local coordination primitive available (transactions), but keep the _shape_ of coordination isomorphic to what a distributed version would need.** The orchestrator is the first-class concept, not the transaction. `sql.withTransaction` is today's implementation; a saga or workflow engine is a possible future one. The call graph above it does not change.

Put another way: a cross-domain flow always has a coordination owner — something that holds the state of "which step are we on, what's been done, what needs undoing on failure." Distributed systems make this owner explicit because they have to (no shared transaction to implicitly own it). A single-DB app can let the database transaction own it — same role, stronger primitive, no ceremony.

**What we preserve now, regardless of whether we ever distribute:**

- Services only call their own repositories + other Services. No reaching across domains into another's tables.
- Domain Services are Schema-typed at their boundaries — already RPC-compatible.
- Orchestrators live in `packages/workflows/` and are the only code that touches multiple domains.
- Activities invoked from an orchestrator are idempotent by contract (upsert, not blind insert; sha1-keyed writes, not autoincrement).

**What we do not pre-pay:**

- Compensating transactions
- Outbox / event log
- Eventual-consistency reasoning internal to a flow
- Workflow engine infrastructure

**The discipline is enforced by package boundaries, not by giving up transactions.** Transactions are a superpower that can quietly hide cross-domain reach-ins — if an import workflow started querying `user_library` directly because "it's just SQL," the shape would rot silently and a future extraction would turn painful. The rule "services only talk to their own repos + other Services" is what makes the shape survive a technology swap; the transaction is the implementation we use while we're one process.

**When the transaction stops being adequate** — writes span systems that cannot share a DB transaction (DB + external HTTP + message bus), long-running processes span requests, or replay/audit of orchestration becomes a requirement — we swap the coordination primitive for a saga, outbox, or workflow engine. The call graph, activity boundaries, and idempotency guarantees do not change. That swap is localized to the orchestrator package.

This is the inversion: typical modular-monolith thinking restrains the present to prepare for the future. We take full advantage of the present and keep the shape _isomorphic_ to the future. Pragmatism with an escape hatch, rather than eternal anticipation of a split that may never come.

### Future extraction

When a domain grows out of the monolith — its own DB, its own process, separate deploy — the extraction is mechanical:

1. The domain's Service interface is already Effect-native and Schema-typed. Keep it.
2. Replace the in-process Layer with `@effect/rpc` client/server. Local call becomes a typed RPC. Effect handles serialization (Schema is already on the wire).
3. Orchestrators don't change — they still call `GameCatalog.persistImport(...)`. Only the Layer they're provided changes.

**Events and outbox come back only if and when we need them:**

- Cross-process fan-out (one trigger, N consumers, independent failure domains)
- Durable queueing for external IO that can fail (sending a webhook, running an external scraper)
- Reactive workflows that genuinely can't be phrased as orchestrated pipelines

Until then, building that infrastructure is speculative ceremony.

### Monorepo Structure

```
romserve/
  packages/
    core/          # content store, hashing, dedup
    catalog/       # game metadata, ratings, system definitions
    library/       # user collection, play status, favorites
    collections/   # smart collection engine, query language
    targets/       # device profiles, delivery methods, sync
    saves/         # save file management, backup, conflict resolution
    firmware/      # firmware checking and deployment
    workflows/     # top-level orchestrators composing domain Services
    ui/            # design system: tokens + 3-layer component architecture
    server/        # shared RPC contract/client — imported by the app that serves
                   # it and the apps that call it (apps cannot import each other)
  apps/            # SHELLS. Each is a deployable: mounts modules, supplies
                   # platform (database, telemetry, logging, auth, mounting).
    web/           # main dashboard PWA
    remote/        # phone remote control
    player/        # browser play (RetroArch WASM)
    cli/           # CLI — currently the only shell with a composition root
  plugins/
    indexer-api/   # plugin interface definition (actual indexer in separate repo)
  docs/
    effect-smol/   # cloned Effect v4 reference
```

### Multi-App Packaging

Multiple apps bundled into a **single Docker container**, served on different routes:

| App    | Route     | Purpose                                           |
| ------ | --------- | ------------------------------------------------- |
| web    | `/`       | Main dashboard PWA — browse, curate, manage       |
| remote | `/remote` | Phone remote control — quick actions, now playing |
| player | `/play`   | Browser play — RetroArch WASM, save sync          |

---

## 6. API & Integration

### Effect HttpApi + OpenAPI

**The API is public.** People will build on top of RomServe.

```
Effect HttpApi definition (Schema-first)
  → Server handlers (Bun, with validation)
  → OpenAPI spec (auto-generated, public)
  → AtomHttpApi client (our frontend, type-safe, reactive)
  → TypeScript SDK (npm package, same types)
  → CLI (wraps SDK)
  → Any third-party client (from OpenAPI spec)
```

Define endpoints once with Effect Schema. Get: server handlers with validation, OpenAPI docs, a typed JS client with Atom integration, and a public spec anyone can consume.

Real-time updates (download progress, projection status) via WebSocket endpoints.

### SDK

- npm package: `@romserve/sdk`
- Generated from the same HttpApi types — fully typed, zero drift
- Covers every API endpoint: search, library, collections, projection, settings

### CLI

- Wraps the SDK. Every API operation is a CLI command.
- **Structured output**: JSON when piped, pretty-printed when interactive (TTY detection)
- **Composable**: pipe commands — search → add → create collection → project it
- **Discoverable**: `romserve --help` is comprehensive
- **Idempotent**: running the same command twice doesn't double-add games

```bash
# Human or AI agent — same commands
romserve search --system gba,nes,snes,gb,gbc,pce \
  --genre platformer --top 10-per-system
romserve library add <ids>
romserve collection create "Pocket Platformers" \
  --query '{"systems":["gba","nes","snes","gb","gbc","pce"],"genre":"platformer","top":10}'
romserve collection project analog-pocket
```

### AI Agent Usage

No AI is built into RomServe — but the CLI is machine-friendly by default:

1. Read `romserve --help` to discover capabilities
2. JSON output for programmatic parsing
3. Chain commands to accomplish complex goals
4. Use SDK directly in JS/TS environments

---

## 7. Frontend

### SPA Architecture

**Full SPA, no server rendering.** Static React bundle served by Bun. No SSR, no RSC, no Next.js. Feels like a native application — instant navigation, no page reloads.

Bun serves: static frontend bundle + HttpApi + WebSocket connections. All routing is client-side (TanStack Router).

### Frontend Patterns

- **Forms everywhere**: Settings, target config, collection builder. Mantine form handling, submitted to HttpApi endpoints.
- **Server-driven data**: Game lists, collection results, search — all from the server. Frontend displays, doesn't compute.
- **Commands**: Thumb up/down, project, import, download. Fire-and-forget mutations.
- **Real-time**: WebSocket for download progress, projection status, import progress.
- **Virtualized lists**: Thousands of ROMs — virtualized grid (box art) and table (list view).
- **Mobile-first**: Responsive, works great on phone. Rich desktop experience.

### Client-Side State: Effect Atom

Effect Atom (`effect/unstable/reactivity/Atom`) handles the thin layer of client state:

- **AtomHttpApi queries**: Fetch game lists, search results. Returns `AsyncResult<A, E>` with suspense.
- **AtomHttpApi mutations**: Thumb up/down, project, import. Reactivity keys auto-invalidate related queries.
- **UI state atoms**: View mode (grid/list), sidebar state, modal state.
- **Real-time atoms**: WebSocket-backed atoms for live status.

No separate data-fetching library. AtomHttpApi covers queries, mutations, caching, invalidation, and loading states end-to-end.

**Offline support** (future): `Atom.serializable()` for IndexedDB persistence. Service worker queues failed mutations.

### Design System: 3-Layer Component Architecture

The UI package wraps Mantine with a design system built on **tokens**. Never use raw Mantine components in app code.

#### Design Tokens

Tokens control **every visual decision**. No hardcoded pixel values, no raw colors, no inline spacing anywhere. Swapping a token file completely reskins the application.

```
tokens/
  colors.ts      # semantic: primary, surface, destructive, success, muted, accent
  spacing.ts     # xs, sm, md, lg, xl, xxl — every margin, padding, gap
  typography.ts  # font families, sizes, weights, line heights per role
  radius.ts      # border radius scale — sharp (0) to fully rounded
  elevation.ts   # shadow levels for cards, modals, dropdowns
  borders.ts     # widths, styles, colors per context (input, card, divider)
  breakpoints.ts # responsive breakpoints (mobile-first)
  animation.ts   # transition durations, easing curves
  sizing.ts      # component heights (input, button, avatar, thumbnail, card)
```

Tokens feed into Mantine's theme configuration. The entire visual identity is changeable from one place.

#### Layer 1: Base Components

Thin wrappers around Mantine primitives. Token enforcement, consistent API, default props. **Only layer that imports from `@mantine/*`.**

```
base/  Button, TextInput, Card, Modal, DataTable, Select, Badge, ...
```

#### Layer 2: Composite Components

Domain-aware, composed from base components. Pure: props in, JSX out.

```
composite/  GameCard, GameList, CollectionBuilder, DeviceCard,
            DownloadProgress, SystemBadge, RatingDisplay, ...
```

#### Layer 3: Layouts

Page-level containers composing composites. Responsive behavior, route-level data loading.

```
layouts/  AppShell, LibraryLayout, SettingsLayout, TargetLayout, MobileLayout, ...
```

**Import rule**: App → Layouts → Composites → Base → Mantine. No skipping layers.

---

## 8. Testing

### Strategy

**Vitest is the single test runner.** No Bun test, no separate Storybook test-runner.

| What              | How                                                                               |
| ----------------- | --------------------------------------------------------------------------------- |
| Component tests   | Stories with play functions → `@storybook/addon-vitest` runs them as Vitest tests |
| Server unit tests | Standard Vitest test files                                                        |
| Integration tests | Vitest with Effect test utilities                                                 |
| API tests         | Vitest hitting HttpApi handlers                                                   |

### Storybook = Tests

Every package with UI components gets its own Storybook. **Stories ARE the tests.**

```
packages/ui/          → Storybook (base components)
packages/library/     → Storybook (library composites)
packages/collections/ → Storybook (collection builder)
packages/targets/     → Storybook (device cards, sync)
apps/web/             → Storybook (full pages, integration)
apps/remote/          → Storybook (remote control UI)
```

- Write stories with `play` functions containing assertions (`storybook/test`)
- `@storybook/addon-vitest` transforms stories into Vitest tests
- Run `vitest` → stories execute as tests (render + play function assertions)
- One file = visual documentation + interactive demo + test
- Pure components: props in, JSX out, no implicit dependencies

**Hard constraints (non-negotiable):**

- **No separate UI component test files.** If a component needs coverage, write a story with a `play` function. `*.test.ts(x)` files under UI packages are forbidden.
- **Strict pnpm compliance.** Stories-as-tests must run with `hoist=false`, `shamefully-hoist=false`, and `ignore-scripts=true`. No transitive-dep leakage — every runtime/test dep (`vitest`, `@vitest/browser`, `@vitest/browser-playwright`, `playwright`, `storybook`, `@storybook/addon-vitest`, `@storybook/react-vite`, `vite`) is declared explicitly in each UI package's `devDependencies` via `catalog:` refs.
- **Single-version policy across the monorepo.** All versions live in `pnpm-workspace.yaml`'s `catalog:` block. Root `package.json` additionally declares `pnpm.overrides` (pinned exact versions) for `vite`, `vitest`, `react`, `react-dom`, `storybook`, and `@vitejs/plugin-react` so transitive resolutions can never drift.
- **Incomplete upstream manifests are patched, not hoisted.** When an upstream package imports something it doesn't declare (e.g. `storybook` dynamically loading `@storybook/react-vite`, or `@mantine/hooks` importing from `react-dom` without listing it as a peer), the fix is a `packageExtensions` entry in `pnpm-workspace.yaml`. Never use `public-hoist-pattern` or `shamefully-hoist` as a workaround.
- **Post-install scripts stay disabled.** Browser binaries (Playwright chromium) are installed explicitly via `pnpm exec playwright install chromium`, not via `ignore-scripts=false`. Document this as a one-time step; CI runs it as an explicit Moon task.

---

## 9. Data Model

### SQLite Schema

```sql
-- Content store. A row per distinct ROM blob in the CAS.
-- game_id groups regional/revision variants under one game concept.
-- Region, language, revision, source, quality, etc. live in rom_tags.
roms (
  sha1 TEXT PRIMARY KEY,
  game_id INTEGER REFERENCES games(id),   -- null for unmatched (review queue) and orphan homebrew
  system TEXT NOT NULL,                   -- canonical system slug
  source_path TEXT NOT NULL,              -- full path at first-import time; first-writer-wins, audit/inference trail
  display_name_override TEXT,             -- user-supplied name for unmatched ROMs, or overrides the game's title for this blob
  part TEXT,                              -- "disc-1", "side-a", null for single-blob games
  size_bytes INTEGER,
  format TEXT                             -- nes, sfc, chd, md, etc.
)

-- Per-blob tags. Region, language, revision, source, quality.
-- Namespace-prefixed (`region:usa`, `source:romhack`, `quality:bad-dump`).
rom_tags (
  sha1 TEXT REFERENCES roms(sha1) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  origin TEXT,                            -- "dat" | "inference" | "user"
  PRIMARY KEY (sha1, tag)
)

-- Games. One row per game concept (Link to the Past, not Link to the Past USA).
-- Holds display metadata and user state; variants live in `roms`.
-- Genre, franchise, composer, era live in game_tags.
games (
  id INTEGER PRIMARY KEY,
  title TEXT,            -- canonical display title
  system TEXT,
  year INTEGER,
  rating_igdb REAL,
  rating_moby REAL,
  rating_user INTEGER    -- thumbs up=10, down=0, null=unrated
)
-- Note: there is no "best ROM" column. Picking one ROM per game is a
-- smart-query concern (region/language preferences, size budget, target
-- compatibility) and the answer varies per user and per target.

-- Per-game-concept tags. Genre, franchise, composer, era, user collections.
game_tags (
  game_id INTEGER REFERENCES games(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  origin TEXT,                            -- "igdb" | "moby" | "user"
  PRIMARY KEY (game_id, tag)
)

-- Review queue: unmatched files awaiting user confirmation or manual tagging.
-- Review queue: unmatched files awaiting user confirmation or manual tagging.
-- Every entry has a sha1 (eager CAS — we hashed and stored the blob). The
-- proposed_tags set may be empty if context inference had nothing to suggest.
import_review (
  id INTEGER PRIMARY KEY,
  sha1 TEXT NOT NULL,
  source_path TEXT NOT NULL,
  proposed_system TEXT,
  proposed_tags TEXT,                     -- JSON array of tag strings (may be [])
  discovered_at TEXT
)

-- User's personal collection
user_library (
  game_id INTEGER REFERENCES games(id),
  status TEXT,           -- want_to_play | playing | finished | abandoned | thumbs_down
  favorited BOOLEAN,
  added_at TEXT,
  last_played_at TEXT
)

-- The one composite entity: a folder that answers a query.
-- Replaces the former targets / target_profiles / target_systems trio.
smart_collections (
  id INTEGER PRIMARY KEY,
  name TEXT,
  query TEXT,            -- JSON: filters, operators, source (store or another collection)
  source_id INTEGER REFERENCES smart_collections(id),  -- null = source is the store
  layout TEXT,           -- JSON: templates, aliases, formats, sidecars, ordinals
  path TEXT,             -- folder to write; transport is the OS's problem
  materialization TEXT,  -- "virtual" | "materialized" — selects the ProjectionWriter layer
  seed INTEGER,          -- persisted, so randomized selection is stable across retries
  system_weights TEXT,   -- JSON
  genre_weights TEXT     -- JSON
)

-- Save files. One row per upload. Rows are never updated or deleted —
-- that's how we get history and safety without a separate backup system.
-- parent_id makes this a DAG: two rows sharing a parent are a branch.
saves (
  id INTEGER PRIMARY KEY,
  game_id INTEGER REFERENCES games(id),
  device_id INTEGER,
  kind TEXT,             -- save_ram | save_state | auto_save
  slot TEXT,             -- filename on the device: "001", "auto", "Pre-Kefka"
  sha1 TEXT,             -- pointer to the blob in the CAS
  parent_id INTEGER REFERENCES saves(id),  -- null = root of a line
  branch_name TEXT,      -- user-facing label, auto-seeded from device name
  file_created_at TEXT,  -- on-device mtime (when the user actually wrote the file)
  uploaded_at TEXT,
  size_bytes INTEGER
)

-- What each device is currently holding, per game + slot. This is what makes
-- parentage knowable: the next upload from a device descends from its head.
device_heads (
  device_id INTEGER,
  game_id INTEGER REFERENCES games(id),
  slot TEXT,
  save_id INTEGER REFERENCES saves(id),
  synced_at TEXT,
  PRIMARY KEY (device_id, game_id, slot)
)

-- Target profiles: declarative documents describing how to deliver to a device.
-- Ships with seed profiles (MiSTer, Pocket, Batocera, Knulli, Cannoli, etc.)
-- but users can add/edit/clone their own. Not hardcoded in source.
target_profiles (
  id TEXT PRIMARY KEY,
  name TEXT,
  source TEXT,           -- "builtin" | "user"
  document TEXT,         -- full profile as JSON (system map, templates, delivery, firmware)
  updated_at TEXT
)

-- DAT catalog: ships with No-Intro + Redump bundle, refreshable.
dats (
  id INTEGER PRIMARY KEY,
  source TEXT,           -- "no-intro" | "redump" | "user"
  system TEXT,
  name TEXT,             -- DAT header name
  version TEXT,
  file_sha1 TEXT,        -- hash of the DAT file itself
  imported_at TEXT
)
```

### Content Store Layout

**One CAS for everything.** ROM blobs and save blobs share the same sharded store. SQLite tables (`roms`, `saves`, etc.) tell you what kind of blob each hash is.

```
$ROMSERVE_DATA/
  store/
    ab/abcdef1234567890...        # every blob by SHA1 — ROMs, save states, save RAM, all of it
  catalog.db                      # SQLite (catalog, library, saves)
  dats/                           # shipped + user DAT files
```

The single-level shard (first two hex chars of the SHA1 → 256 subdirs) is purely a filesystem-performance measure so no one directory ends up with hundreds of thousands of files. Lookup is O(1) — we have the hash, so we compute the path directly. Git uses the same scheme and handles huge repos with it.

There is no "current vs. backup" tree. The most recent `saves` row per `(game, device, kind, slot)` is what a device receives on pull. Older rows stay queryable for the Save State Browser. The projected per-target views (what SyncThing sees, what users browse) are generated from the catalog at delivery time, not stored as separate files.

### Sane Defaults

The user should never need to understand DAT files, No-Intro, or Redump:

- Default region priority: USA > Europe > Japan (for playable genres)
- Default format: uncompressed ROMs for carts, CHD for CD systems
- Default ratings source: IGDB
- All configurable but 99% of users never touch it

---

## 10. Layout

Layout is the half of a Smart Collection that turns a resolved game list into files on disk. It is a **user-editable declarative document**, not a hardcoded device matrix in source.

### Why declarative

There are too many folder conventions to cover exhaustively in code: Cannoli, Knulli, Batocera, MiSTer FPGA, Analog Pocket, EmulationStation Desktop Edition, ROCKNIX, MuOS, AmberELEC, every flavor of handheld. The landscape changes faster than we can ship releases. If someone wants a folder shaped for a device we've never heard of, they write a layout — no pull request, no waiting for us.

This is also the only place device-shaped knowledge is allowed to exist, and it exists as _data describing a folder_, never as a device entity with behavior.

### Layout document shape

Layout is one JSON/YAML document describing how files are rendered:

```
{
  id: "analog-pocket",
  name: "Analog Pocket",
  materialization: "materialized",  # virtual | materialized — the only axis RomServe branches on
  path: "/mnt/pocket-sd",           # a folder. SD card, SMB export, SyncThing dir — all the same here.
  defaults: {                       # applied to every system unless overridden below
    folderTemplate: "/Assets/{system}/common/",
    filenameTemplate: "{title}.{ext}"
  },
  systemAliases: {                  # canonical system → the slug this folder wants
    "nes": "nes", "snes": "snes", "gb": "gb", ...
  },
  systems: {
    "nes": {
      folderTemplate: "/Assets/nes/common/",
      filenameTemplate: "{title}.{ext}",
      allowedFormats: ["nes"],
      convertFrom: { "unf": "nes", "fds": null },    # null = skip
      saves: {
        folderTemplate: "/Saves/nes/",
        filenameTemplate: "{title}.sav",
        stateTemplate: "{title}.state{slot}"
      }
    },
    ...
  },
  firmware: {
    source: "analogue_pocket_github",
    layout: "openfpga_cores"
  }
}
```

Key points:

- **System aliases** normalize the messy real-world naming (`snes` vs `SuperNintendo` vs `Super Nintendo Entertainment System`) to RomServe's canonical systems
- **Templates** use `{title}`, `{region}`, `{ext}`, `{slot}` placeholders — the delivery engine renders paths at projection time
- **Format conversion** is declared (e.g. `cue+bin → chd`) and runs on the server; devices receive exactly what the profile requests. Conversion and zip-at-export are inherently materialized-only concerns and live inside `CopyProjection`.
- **Saves paths live in the profile too** — bidirectional, because the sync client reads saves from the same paths it wrote them to
- **Materialization** selects which `ProjectionWriter` layer runs. It is a Layer choice made when the flow is constructed, not a runtime branch in the writing code.

### Saves are never virtualized

Even on a fully virtual target, **save files are always real files**. A symlink into the CAS would make the emulator write _through_ the link and mutate a content-addressed blob in place — the hash would no longer describe the contents and the store's central invariant would break.

So the rule is: **ROMs virtual where supported, saves always materialized**, then re-hashed and re-ingested on upload. This is also why the rename-in-lockstep invariant (§3.3) matters — the ROM link and the save file must be laid down under the same name in the same pass, because emulators locate `Zelda.srm` by its position next to `Zelda.sfc`.

### Editing

A visual profile editor (form-driven, with live preview of what paths a given game would resolve to) is the goal. JSON/YAML editing remains a power-user escape hatch — and profiles are exportable/shareable as files, so communities can pass around profiles for niche devices.

### Sidecars and generated index files

A projection is not only ROM files. Some folders need a generated file _describing_ the folder: `gamelist.xml` for ES-DE (including favorites), a menu index for GDEMU, `.m3u` files for multi-disc games. These are the same feature — the layout declares an index to emit and its format — so favorites-in-ES-DE and the Dreamcast menu stop being special cases.

### Ordinals need no state

Some layouts number their folders (`/01/`, `/02/`) rather than naming them. The ordinal is position in the resolved list, and resolution is a pure function of `(library, collection, seed)` — so a game lands in the same folder every run without anything being remembered. The layout declares only _that_ the folder is ordinal-numbered.

Adding a game that sorts earlier shifts everything after it, and the copy then rewrites most of the card. That is churn, not incorrectness, and it is not worth persisting assignments to avoid until it is measured to hurt. The case where it stops being theoretical is a **shuffled, ordinal, materialized** collection: rotating the seed reorders everything by design, so every projection rewrites the whole card.

### No compatibility matrix

An earlier draft derived a "which devices can play this game?" matrix by walking every profile. That feature is **cut**. It required exactly the device-capability registry this design eliminates, and nothing depends on it. A user restricting a collection to N64 already knows why.

---

## 11. DAT Strategy

DAT files are the metadata backbone — SHA1/CRC32/MD5 triples that identify ROMs — but **users should never see them**.

### Ship the canonical bundle

RomServe ships with a curated set of **No-Intro** (cartridge-based systems) and **Redump** (optical-media systems) DATs, pulled from the libretro-database mirror. This bundle lives in `packages/catalog/dats/` and covers 95%+ of the ROMs anyone will have.

- **No-Intro**: NES, SNES, GB, GBC, GBA, N64, Genesis, Master System, PC Engine, Neo Geo Pocket, Virtual Boy, Atari 2600/5200/7800, Lynx, WonderSwan, and more
- **Redump**: PS1, PS2, PS3, Dreamcast, Saturn, GameCube, Wii, Xbox, Xbox 360, PC Engine CD, MegaCD, Neo Geo CD

The bundle is refreshed periodically (both at release time and optionally at runtime via background update).

### SHA1 is authoritative

Matching uses SHA1. CRC32 and MD5 are stored for cross-referencing and hash-agility but are not the primary key. On DAT load we detect CRC32 collisions across DATs and surface them, because CRC32 isn't collision-free at scale.

### User-invisible

Users never see a DAT file. "Headered vs unheadered" doesn't matter — if a user has both, both are stored. Smart queries pick the user's preferred variant. The DAT system is plumbing that makes "point at a folder" and "what system does this ROM belong to" work reliably.

### Escape hatches

- **Add custom DAT**: power users can drop additional DAT files (e.g., custom translation patches, ROM hack sets) alongside the shipped bundle
- **Remove DAT**: disable a shipped DAT if it's causing problems
- **Export DAT**: export the current library as a No-Intro-compatible DAT file

### What can go wrong (and how we handle it)

- **Same ROM in multiple DATs**: harmless — same SHA1, so same blob in the CAS. We just pick the first match for display name.
- **Same filename, different SHA1**: different ROMs (e.g., two revisions). CAS handles it naturally — two blobs, one catalog entry each.
- **Unknown ROM**: no DAT match. The blob is hashed into the CAS eagerly and a review queue entry is created with proposed tags from context inference (folder path, filename patterns). When inference yields nothing, the proposal set is empty and the user tags from scratch. No `rom` row until the user confirms. See §3.1 Import flow.

---

## 12. Effect-First Policy

This project is **Effect-first** everywhere Effect can reach. Not "use Effect for async, TS for everything else" — Effect Schema and Effect Services are the default way we express types and modules.

### Schema everywhere

Every type that crosses a module boundary, represents a domain entity, or touches IO is defined with **Effect Schema**. Not plain TS interfaces. Not Zod. Not hand-rolled type guards.

Rationale:

- **Serializable**: Schema types round-trip to JSON for free — HttpApi, SQLite, and RPC boundaries all use the same definitions.
- **Refinable**: `Schema.String.pipe(Schema.pattern(...))` beats `string` with a comment.
- **Testable**: Schema types compose with `@fast-check/vitest` for property-based tests.
- **HttpApi integration**: Schema _is_ the API contract — OpenAPI falls out automatically.

Plain TS types are allowed only for internal helpers that never escape a module (e.g., a local tuple type inside one function).

### Make illegal states unrepresentable

This project follows the modelling discipline from Scott Wlaschin's _Domain Modeling Made Functional_. The point of a type system is that code which does not make sense should not compile. If a combination of values is meaningless in the domain, the types must not permit it — not validate it, not document it, **not permit it**.

Validation is the fallback for data arriving from outside. Inside the domain, prefer a shape that cannot be wrong:

- A union of variants beats a struct of optional fields. `Matched { system, canonicalName } | Unknown {}` beats `{ status, system?, canonicalName? }`, which permits an unknown file with a canonical name.
- A parse at the boundary beats a check at every use. Decode once into a type that carries its guarantees.
- Where this document already relies on a refinement to reject a combination, that is a modelling debt, not a design. Two current examples: `SmartCollection` uses a check to reject `Fit(bytes)` on a `virtual` collection instead of splitting the variants, and the CLI's `ImportPlan` uses an optional-field struct instead of a tagged union.

#### No primitive obsession

> **If an operation that is valid on the primitive is not valid on the domain value, it must not be that primitive.**

A phone number is not a number: multiplying one by two does not produce a phone number. A SHA1 is not a string: uppercasing one, concatenating one, or slicing one does not produce a SHA1. If two values of the same primitive type can be passed to each other's function and the compiler shrugs, the type is wrong.

So every domain value gets a **branded, refined Schema** rather than a bare `string` or `number`:

```ts
export const Sha1 = Schema.String
  .check(Schema.isPattern(/^[a-f0-9]{40}$/))
  .pipe(Schema.brand("Sha1"))
export type Sha1 = typeof Sha1.Type
```

That single declaration buys four things at once, which is the whole argument for Schema over a TS type alias:

1. **Runtime validation** — malformed values fail at the boundary, not three layers in.
2. **A compile-time brand** — a `Sha1` cannot be passed where a `Crc32` is expected, even though both are 40-ish hex strings.
3. **A derived TS type** — no duplicate declaration to drift.
4. **Encode/decode** — the same definition serves SQLite, JSON columns, and the wire.

Applies to identifiers (`Sha1`, `CollectionId`, `GameId`), slugs (`SystemSlug`, `TagString`), filesystem values (paths, filenames, extensions), and any bounded number (byte sizes, seeds, ratings). A value that is genuinely free text — a game's title, a user's note — stays a string, because concatenating two titles really does produce a title.

The failure this prevents is not hypothetical: `core`'s `FileHashes` declares `sha1: string` while `catalog` has a branded `Sha1`, so a CRC32 and a SHA1 are interchangeable across that boundary today.

### Services everywhere

Every module that has observable behavior — including **pure-function modules** — is wrapped as an **Effect Service** and provided through the layer graph.

Why wrap a pure function as a service? **Swappability.** The DAT parser is a pure function today. Tomorrow we want to swap in a faster streaming parser, or a mock for tests, or a WASM implementation. Services in the dependency map = one line to swap. Bare functions = refactor every call site.

The rule: if a module will ever have more than one implementation (prod, test, mock, alternate), it's a Service. In practice that's most of them, so we default to Service.

### What this means in practice

- DAT parser → Service (even though `parseDat(xml) -> DatFile` is pure)
- DatIndex → Service (in-memory today, could be SQLite-backed tomorrow)
- Hasher → Service (Bun `file.hash()` today, streaming WebCrypto tomorrow)
- Catalog, Library, Collections, Targets, Saves — all Services, all composed via Layer
- Test suites provide mock layers; prod provides real layers; nothing else changes

---

## 13. Package Convention

### One README per package, public API documented there

Every package in `packages/*` has a `README.md` that is the **canonical documentation of its public API**. If it's not in the README, it's not public. Internal helpers stay un-exported and undocumented.

### No inline TSDoc

Source files do not carry TSDoc-style block comments for public APIs (`/** ... */` with `@param`, `@returns`, `@example`, etc.). They bloat the source, rot silently, and duplicate what better lives in the README.

What stays in source:

- Short one-line comments for non-obvious invariants
- Effect Schema definitions (which are self-documenting)
- Well-named identifiers

What moves to README:

- The package's purpose
- The exported Services and their interfaces
- Usage examples
- Any gotchas or non-obvious behavior

### Format

Each package README follows the same skeleton: one-line description, what it owns, public Services (with their method signatures), Schema types, events published/subscribed, usage example, notes on non-obvious behavior.

---

## 14. Landscape & Decisions

### Competitors

| Tool         | Stack                  | What It Does                      | Gap vs RomServe                                              |
| ------------ | ---------------------- | --------------------------------- | ------------------------------------------------------------ |
| **RomM**     | Python/Vue (8.6k★)     | Web ROM manager, IGDB integration | No 1G1R, no multi-device, no save sync, no smart collections |
| **igir**     | TypeScript CLI (1.2k★) | ROM organizer, 1G1R, DAT support  | CLI only, no web UI, no device mgmt                          |
| **RomVault** | C#                     | DAT-based ROM auditing            | Desktop, Windows-focused, power-user                         |
| **Retrom**   | Rust/React (600+★)     | Game library manager              | Desktop-focused, no multi-device                             |

**Nobody combines**: CAS + 1G1R + multi-device serving + save sync + smart collections + SD card gen + firmware mgmt + browser play.

### Key Decisions

| Decision                  | Choice                  | Why                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API style                 | Effect HttpApi          | Public OpenAPI spec, not proprietary RPC. People will build on this.                                                                                                                                                                                                                                                                   |
| UI framework              | Mantine                 | Most comprehensive React components. Not shadcn.                                                                                                                                                                                                                                                                                       |
| State management          | Effect Atom             | Built into Effect v4. No TanStack Query.                                                                                                                                                                                                                                                                                               |
| Routing                   | TanStack Router         | Type-safe, client-side only                                                                                                                                                                                                                                                                                                            |
| SSR                       | None                    | Homelab SPA, no SEO needed. No Next.js, no Waku.                                                                                                                                                                                                                                                                                       |
| GraphQL                   | No                      | SDL/resolver maintenance overhead not worth it                                                                                                                                                                                                                                                                                         |
| Downloading               | External plugin         | Legal separation. Core app on GitHub, indexer on GitLab/Codeberg.                                                                                                                                                                                                                                                                      |
| Cross-domain coordination | Top-level orchestrators | Explicit Effect pipelines over domain Services. No event bus until one is actually needed.                                                                                                                                                                                                                                             |
| Future extraction         | `@effect/rpc` swap      | Service interfaces are Schema-typed; local Layer → RPC Layer, orchestrators unchanged.                                                                                                                                                                                                                                                 |
| Test runner               | Vitest only             | Single runner for server + client + Storybook stories                                                                                                                                                                                                                                                                                  |
| Projection language       | TypeScript, no Rust     | Measured: 200k symlinks in **1.3s** (155k/sec) from plain JS on Linux. The work is `symlinkat`-bound, so a native rewrite saves ~1µs on a ~6.5µs op. Incremental diffing is a ~1000x win; a second language is a ~1.3x one. The `ProjectionWriter` Service boundary keeps a native swap available if it is ever measured to be needed. |
| Effect granularity        | Batch, not per-file     | 200k fibers with per-file error channels cost more than the syscalls. Services take a batch, loop plainly inside, and chunk (~5k) for progress and interruption.                                                                                                                                                                       |

### Legal Architecture

- **RomServe** (open source, GitHub): ROM manager. Zero downloading code.
- **RomServe Indexer** (separate repo, GitLab/Codeberg): External plugin for ROM sources. Not bundled.
- Seamless UX but legally separate projects.

---

## 15. Design Phase

Week 1 — no code, just design:

- [ ] Finalize SQLite schema / data model (incl. `saves` history table)
- [ ] Design Target Profile document schema (systems, templates, delivery, saves)
- [ ] Ship seed target profiles for 5–10 canonical devices
- [ ] Verify libretro-database DAT bundle in `packages/catalog/dats/`
- [ ] Map out full HttpApi surface
- [ ] Design React UI (wireframes / mockups), including CAS file-browser view
- [ ] Prototype Smart Collection query language
- [ ] Design token system and base component API
- [ ] Figure out SyncThing `.stignore` management for ROM projections
- [ ] Sketch save sync UX (game-centric browser, recency-based delivery, renumbering option, conflict UI) — details shake out during build
- [ ] Set up monorepo (Moon + Effect + Bun + Vite + Storybook)
- [ ] Set up linting to enforce architectural rules
- [ ] Research: IGDB API for ratings
- [ ] Research: RetroArch WASM for browser play

---

## 16. Not Building Yet

### Current scope: ROM delivery only

The build focus is **delivering ROMs to folders and keeping that delivery correct** as the store grows and queries change. Nothing else. That means: import into the CAS, resolve a query, render a layout, write the projection, reconcile it on every subsequent run.

Deferred — designed in this document, not being built now:

- **Saves** (§3.4, §3.6). The DAG design stands; no code until ROM delivery is done.
- **Firmware** (§3.8). Device-shaped by nature, so it becomes a **sister tool in the monorepo** with its own model. It must never reintroduce a device entity into collections.
- Browser play (§3.7), Blockbuster mode (§3.9), Hype mode (§3.10)

### Never

- On-the-fly format conversion via FUSE (too CPU intensive)
- Our own SyncThing replacement (any folder-mover works; RomServe writes a path)
- FUSE virtual filesystem (per-file symlinks + Samba `wide links` cover virtual delivery)
- Merging save branches (impossible for opaque binaries — branch, checkout, abandon only)
- Transport awareness of any kind (no `.stignore` management, no protocol plugins)
- Event bus / outbox / PubSub — orchestrators cover every flow we have. Revisit when extracting a domain to its own process, when we add durable external IO that can fail independently (webhooks, external scrapers), or when a genuine fan-out pattern appears.
- Multiple stored formats per system (one canonical format that works everywhere)
