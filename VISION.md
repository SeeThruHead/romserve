# RomServe

Radarr/Sonarr for retro games. Self-hosted web app that manages your entire retro gaming life — ROMs, saves, firmware, devices, SD cards — across every way of playing.

## Table of Contents

1. [Problem & Philosophy](#1-problem--philosophy)
2. [Core Concepts](#2-core-concepts) — Store, Library, Smart Collections, Targets
3. [Features](#3-features) — ROM management, curation, multi-device, saves, plugins
4. [Technical Stack](#4-technical-stack) — Effect v4, Bun, React, Mantine, Vite
5. [Architecture](#5-architecture) — Modular monolith, outbox pattern, domain boundaries
6. [API & Integration](#6-api--integration) — HttpApi, OpenAPI, CLI, SDK
7. [Frontend](#7-frontend) — SPA, Atom, design system, 3-layer components
8. [Testing](#8-testing) — Vitest, Storybook-as-tests
9. [Data Model](#9-data-model) — SQLite schema, content store layout
10. [Device Profiles](#10-device-profiles) — 15+ supported devices
11. [Landscape & Decisions](#11-landscape--decisions) — Competitors, framework choices
12. [Design Phase](#12-design-phase) — Week 1 plan
13. [Not Building Yet](#13-not-building-yet)

---

## 1. Problem & Philosophy

### The Problem

You have 15+ devices that play retro games. Each has different folder layouts, different format requirements, different SD cards that corrupt, different firmware versions. Your saves are scattered. You don't know what you've played. Your EverDrive SD card corrupted a year ago and you haven't touched it since. You want to just play games but you spend all your time managing files.

### Philosophy

- **Radarr/Sonarr model**: You say "I want this game." RomServe finds it, downloads it, organizes it, and delivers it to all your devices. The user never needs to know about DAT files, No-Intro, Redump, or any of the ROM management ecosystem.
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
       └→ Smart Collections (queries over your library)
            └→ Targets (devices that receive the results)
```

### Store

Content-addressable ROM store. Single copy of every ROM, stored by hash. One canonical format per system (uncompressed ROM for carts, CHD for CD). Deduped on import. The Store is the source of truth.

### Library

Your personal collection within the Store. Games you own, have played, want to play, have rated. Tracks your relationship with each game: favorited, thumbs-down'd, finished, currently playing, abandoned.

### Smart Collections

A Smart Collection is a **server-side query** that produces a list of ROMs. Examples:

- "All GBA platformers rated above 7"
- "Top 100 SNES games"
- "Games I've favorited"
- "Games I haven't played yet, weighted toward genres I like"

Smart Collections are live — they update as your library changes. The query engine, weighting algorithm, and size budget fitting all run server-side against SQLite. The frontend sends a collection definition; the server returns a resolved game list.

#### Weighting System

For size-constrained targets (SD cards), Smart Collections use weighted selection:

1. **Favorites / thumbs-up**: Highest priority, always included
2. **Currently playing**: Always included
3. **User preferences**: "I really like platformers", "I care about GBA more than PC Engine"
4. **Ratings**: External ratings (IGDB, MobyGames) as baseline
5. **System priority**: Per-target system weights ("lots of SNES RPGs, some GB, minimal PCE")
6. **Genre priority**: "Platformers > RPGs > Puzzle > Everything else"
7. **Fill**: After priorities satisfied, fill remaining space with a balanced mix

#### Collection Inheritance

Each Target gets one Smart Collection (which can inherit from a base). Two levels max:

```
Base Collection: "All my favorites + top rated games"
  └→ Pocket Collection (inherits): "...but only cart systems, weighted toward handhelds"
  └→ MiSTer Collection (inherits): "...but all systems, weighted toward arcade/console"
  └→ Android Collection (inherits): "...but top 100 per system only"
```

### Targets

A Target is a device or destination. Each Target has:

- Which systems it supports (auto-filters collections)
- Directory layout / format requirements
- Delivery method (SMB symlinks, SyncThing, SD card, browser)
- Size budget (for SD cards)
- One Smart Collection assigned to it

---

## 3. Features

### 3.1 ROM Management (Build First)

The foundation — everything else depends on it.

- **Content-addressable store**: SHA1 hashing, dedup, one canonical format per system
- **Import**: Point at a directory of ROMs → hashed, cataloged, deduped, moved into store
- **Search & Add**: Search your catalog, or search via external Indexer plugin
- **Catalog**: SQLite with full game metadata — system, region, languages, year, genres, ratings
- **System compatibility matrix**: Each ROM knows which devices can play it
- **ROM hacks**: Won't match known hashes, tagged as hack/homebrew in DB, stored alongside regular ROMs

#### Indexer Plugin (Downloading is External)

**RomServe itself does not download ROMs.** This is intentional for legal reasons.

Downloading is handled by a separate **Indexer plugin** in its own repo (GitLab/Codeberg, not GitHub). The Indexer implements a plugin API:

```
Plugin API:
  search(query, system) → [{ title, region, size, source_id }]
  download(source_id, dest_path) → status
  available_systems() → [{ system, rom_count }]
  audit(system, existing_hashes) → [{ missing_title, source_id }]
```

The Indexer handles: archive.org integration, 1G1R selection (No-Intro/Redump), DAT file management, bulk downloads, English + playable Japanese filtering.

From the user's perspective it's seamless — search in the web UI, game appears. But the core project has zero downloading code.

### 3.2 Game Curation & Discovery

- **Thumbs up / down**: Promotes to or removes from library
- **Ratings**: Auto-fetched from IGDB/MobyGames on import
- **Metadata + box art**: Library view with poster cards like Sonarr/Radarr
- **Play tracking**: Currently playing, finished, abandoned
- **Search**: Full-text search on backend, saved searches become smart collections

### 3.3 Multi-Device Serving

Every device gets games in its own format and directory layout. See [Device Profiles](#10-device-profiles) for the full list.

### 3.4 SyncThing Integration

Manage SyncThing, don't replace it:

- Point SyncThing at the real ROM/save directories
- RomServe manages `.stignore` files per device
- Each device's ignore list = the inverse of its Smart Collection
- Adding/removing a game = updating the ignore list → SyncThing handles the rest
- No file duplication on the server

### 3.5 SD Card Management

- Plug in SD card → web app detects it, shows what's on it
- One-click re-image: correct layout with your Smart Collection, sized to fit
- Incremental updates: add new games, remove finished/thumbs-downed
- Via web app on Mac: download SD card image
- Via phone PWA: manage SD card directly
- Text manifest on card: what was written and when
- If target needs zip format → zip at export time (never stored as zip)

### 3.6 Save Game Syncing

- SRM files sync between MiSTer and RetroArch devices
- Save states sync where formats are compatible
- Automatic incremental backups — never lose a save
- UI to browse save history: "revert all devices to this save state for this game"
- Conflict resolution UI: two devices diverged, pick which save to keep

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

### Modular Monolith

Domains are isolated and communicate exclusively via an **event bus**. No domain may import from or directly call another domain.

- **Testability**: Each domain tested in isolation
- **Replaceability**: Swap out any domain without touching others
- **Future-proofing**: Any domain can be extracted into a separate service later
- **Clear boundaries**: Forces clean API design between domains

### Domain Boundaries

| Domain          | Owns                                       | Publishes                           | Subscribes To                |
| --------------- | ------------------------------------------ | ----------------------------------- | ---------------------------- |
| **Store**       | ROM blobs, hashes, dedup                   | RomImported, RomDeleted             | —                            |
| **Catalog**     | Game metadata, ratings, system info        | GameCataloged                       | RomImported                  |
| **Library**     | User collection, play status, favorites    | GameAdded, StatusChanged, GameRated | GameCataloged                |
| **Collections** | Smart collection definitions, query engine | CollectionUpdated                   | LibraryEvents, CatalogEvents |
| **Targets**     | Device profiles, delivery, sync            | SyncRequested, SyncCompleted        | CollectionUpdated            |
| **Saves**       | Save files, backups, conflict resolution   | SaveDetected, SaveConflict          | TargetEvents                 |
| **Firmware**    | Firmware sources, versions, deployment     | FirmwareUpdated                     | —                            |

### Server-Side Events: Outbox + PubSub

Domain events use the **outbox pattern**: events are written to a SQLite outbox table as part of the domain transaction, then a drain process publishes to Effect PubSub.

```
Domain action (e.g., rate a game)
  → BEGIN transaction
  → UPDATE user_library SET rating = ...
  → INSERT INTO outbox (event_type, payload, created_at)
  → COMMIT

Drain process (Effect fiber, runs continuously):
  → Poll outbox for unprocessed events
  → Publish each to PubSub
  → Mark as processed (or delete)
  → On startup: replay any unprocessed events from last crash
```

Today this is one process — the drain fiber reads SQLite and publishes to in-memory PubSub. If we later extract a domain into its own service, the drain publishes to NATS/Redis Streams instead. Domain subscriber code doesn't change — only the bus adapter moves.

Typed domain events defined with Effect Schema:

```
StoreEvents:    RomImported, RomDeleted
LibraryEvents:  GameAdded, GameRated, StatusChanged
CollectionEvents: CollectionUpdated
TargetEvents:   SyncRequested, SyncCompleted
SaveEvents:     SaveDetected, SaveConflict
```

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
    events/        # event bus, typed events, domain contracts
    ui/            # design system: tokens + 3-layer component architecture
    server/        # HttpApi handlers, WebSocket, serves static frontend
  apps/
    web/           # main dashboard PWA
    remote/        # phone remote control
    player/        # browser play (RetroArch WASM)
    cli/           # CLI wrapping SDK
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

Real-time updates (download progress, sync status) via WebSocket endpoints.

### SDK

- npm package: `@romserve/sdk`
- Generated from the same HttpApi types — fully typed, zero drift
- Covers every API endpoint: search, library, collections, targets, sync, settings

### CLI

- Wraps the SDK. Every API operation is a CLI command.
- **Structured output**: JSON when piped, pretty-printed when interactive (TTY detection)
- **Composable**: pipe commands — search → add → create collection → sync target
- **Discoverable**: `romserve --help` is comprehensive
- **Idempotent**: running the same command twice doesn't double-add games

```bash
# Human or AI agent — same commands
romserve search --system gba,nes,snes,gb,gbc,pce \
  --genre platformer --top 10-per-system
romserve library add <ids>
romserve collection create "Pocket Platformers" \
  --query '{"systems":["gba","nes","snes","gb","gbc","pce"],"genre":"platformer","top":10}'
romserve target sync analog-pocket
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
- **Commands**: Thumb up/down, sync, import, download. Fire-and-forget mutations.
- **Real-time**: WebSocket for download progress, sync status, import progress.
- **Virtualized lists**: Thousands of ROMs — virtualized grid (box art) and table (list view).
- **Mobile-first**: Responsive, works great on phone. Rich desktop experience.

### Client-Side State: Effect Atom

Effect Atom (`effect/unstable/reactivity/Atom`) handles the thin layer of client state:

- **AtomHttpApi queries**: Fetch game lists, search results. Returns `AsyncResult<A, E>` with suspense.
- **AtomHttpApi mutations**: Thumb up/down, sync, import. Reactivity keys auto-invalidate related queries.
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

- Write stories with `play` functions containing assertions (`@storybook/test`)
- `@storybook/addon-vitest` transforms stories into Vitest tests
- Run `vitest` → stories execute as tests (render + play function assertions)
- One file = visual documentation + interactive demo + test
- Pure components: props in, JSX out, no implicit dependencies

---

## 9. Data Model

### SQLite Schema

```sql
-- Content store
roms (
  sha1 TEXT PRIMARY KEY,
  filename TEXT,        -- No-Intro canonical name
  system TEXT,
  title TEXT,           -- parsed from filename
  region TEXT,
  languages TEXT,
  revision TEXT,
  size_bytes INTEGER,
  format TEXT            -- nes, sfc, chd, md, etc.
)

-- Deduplicated game identity
games (
  id INTEGER PRIMARY KEY,
  title TEXT,            -- canonical
  system TEXT,
  year INTEGER,
  genres TEXT,           -- JSON array
  rating_igdb REAL,
  rating_moby REAL,
  rating_user INTEGER    -- thumbs up=10, down=0, null=unrated
)

-- Which ROMs are versions of which game
game_roms (
  game_id INTEGER REFERENCES games(id),
  rom_sha1 TEXT REFERENCES roms(sha1),
  is_best BOOLEAN        -- the 1G1R pick
)

-- User's personal collection
user_library (
  game_id INTEGER REFERENCES games(id),
  status TEXT,           -- want_to_play | playing | finished | abandoned | thumbs_down
  favorited BOOLEAN,
  added_at TEXT,
  last_played_at TEXT
)

-- Query-based dynamic lists
smart_collections (
  id INTEGER PRIMARY KEY,
  name TEXT,
  query TEXT,            -- JSON: system filters, genre filters, rating thresholds, etc.
  parent_id INTEGER REFERENCES smart_collections(id)
)

-- Device destinations
targets (
  id INTEGER PRIMARY KEY,
  name TEXT,
  device_type TEXT,      -- references device profile
  smart_collection_id INTEGER REFERENCES smart_collections(id),
  size_budget_bytes INTEGER,
  delivery_method TEXT,  -- symlink, syncthing, sd_card, smb, browser
  system_weights TEXT,   -- JSON
  genre_weights TEXT     -- JSON
)

target_systems (
  target_id INTEGER REFERENCES targets(id),
  system TEXT
)

-- Save files
saves (
  id INTEGER PRIMARY KEY,
  game_id INTEGER REFERENCES games(id),
  device_id INTEGER,
  type TEXT,             -- srm, save_state, auto_save
  sha1 TEXT,
  timestamp TEXT,
  size_bytes INTEGER
)

-- Event outbox for domain events
outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT,
  payload TEXT,          -- JSON
  created_at TEXT,
  processed_at TEXT      -- NULL until drained
)

-- Built-in device profiles (not user-editable)
device_profiles (
  id TEXT PRIMARY KEY,
  name TEXT,
  dir_layout TEXT,
  supported_systems TEXT,  -- JSON
  supported_formats TEXT,  -- JSON per system
  firmware_sources TEXT    -- JSON
)
```

### Content Store Layout

```
$ROMSERVE_DATA/
  store/
    ab/cd/abcdef1234567890...    # ROM blobs by SHA1
  catalog.db                      # SQLite
  saves/
    current/                      # active saves (what gets synced)
    backups/                      # incremental save history
```

### Sane Defaults

The user should never need to understand DAT files, No-Intro, or Redump:

- Default region priority: USA > Europe > Japan (for playable genres)
- Default format: uncompressed ROMs for carts, CHD for CD systems
- Default ratings source: IGDB
- All configurable but 99% of users never touch it

---

## 10. Device Profiles

| Device                       | Delivery                     | Directory Layout             |
| ---------------------------- | ---------------------------- | ---------------------------- |
| MiSTer FPGA                  | SMB/CIFS (symlinks)          | `/games/NES/`, `/games/PSX/` |
| RetroArch (Linux/Steam Deck) | SMB (symlinks)               | RetroArch standard           |
| Android handhelds            | SyncThing (ignore list mgmt) | RetroArch standard           |
| Analog Pocket                | SD card management           | `/Assets/nes/common/`        |
| SD2SNES / FXPak Pro          | SD card management           | Flat per system              |
| SuperNT (jailbreak)          | SD card management           | Analogue format              |
| Mega SG (jailbreak)          | SD card management           | Analogue format              |
| N64 EverDrive / SummerCart   | SD card management           | Flat                         |
| GBA / GB EverDrive           | SD card management           | Flat                         |
| Sega Saturn ODE (Saru)       | SD card management           | Device-specific              |
| Dreamcast GDMU               | SD card management           | GDI layout                   |
| Mega SD                      | SD card management           | Device-specific              |
| Wii                          | Hard drive                   | USB Loader format            |
| Batocera / ReplayOS          | SMB or local                 | Batocera layout              |
| Browser                      | RetroArch WASM               | Streamed from server         |

---

## 11. Landscape & Decisions

### Competitors

| Tool         | Stack                  | What It Does                      | Gap vs RomServe                                              |
| ------------ | ---------------------- | --------------------------------- | ------------------------------------------------------------ |
| **RomM**     | Python/Vue (8.6k★)     | Web ROM manager, IGDB integration | No 1G1R, no multi-device, no save sync, no smart collections |
| **igir**     | TypeScript CLI (1.2k★) | ROM organizer, 1G1R, DAT support  | CLI only, no web UI, no device mgmt                          |
| **RomVault** | C#                     | DAT-based ROM auditing            | Desktop, Windows-focused, power-user                         |
| **Retrom**   | Rust/React (600+★)     | Game library manager              | Desktop-focused, no multi-device                             |

**Nobody combines**: CAS + 1G1R + multi-device serving + save sync + smart collections + SD card gen + firmware mgmt + browser play.

### Key Decisions

| Decision         | Choice                | Why                                                                  |
| ---------------- | --------------------- | -------------------------------------------------------------------- |
| API style        | Effect HttpApi        | Public OpenAPI spec, not proprietary RPC. People will build on this. |
| UI framework     | Mantine               | Most comprehensive React components. Not shadcn.                     |
| State management | Effect Atom           | Built into Effect v4. No TanStack Query.                             |
| Routing          | TanStack Router       | Type-safe, client-side only                                          |
| SSR              | None                  | Homelab SPA, no SEO needed. No Next.js, no Waku.                     |
| GraphQL          | No                    | SDL/resolver maintenance overhead not worth it                       |
| Downloading      | External plugin       | Legal separation. Core app on GitHub, indexer on GitLab/Codeberg.    |
| Event bus        | Outbox table + PubSub | Durable + fast. Designed for future service extraction.              |
| Test runner      | Vitest only           | Single runner for server + client + Storybook stories                |

### Legal Architecture

- **RomServe** (open source, GitHub): ROM manager. Zero downloading code.
- **RomServe Indexer** (separate repo, GitLab/Codeberg): External plugin for ROM sources. Not bundled.
- Seamless UX but legally separate projects.

---

## 12. Design Phase

Week 1 — no code, just design:

- [ ] Finalize SQLite schema / data model
- [ ] Define all device profiles (directory layouts, formats, firmware sources)
- [ ] Map out full HttpApi surface
- [ ] Design React UI (wireframes / mockups)
- [ ] Prototype Smart Collection query language
- [ ] Design token system and base component API
- [ ] Figure out SyncThing ignore list management
- [ ] Figure out save sync strategy (SRM mapping MiSTer ↔ RetroArch)
- [ ] Set up monorepo (Moon + Effect + Bun + Vite + Storybook)
- [ ] Set up linting to enforce architectural rules
- [ ] Research: IGDB API for ratings
- [ ] Research: RetroArch WASM for browser play

---

## 13. Not Building Yet

- On-the-fly format conversion via FUSE (too CPU intensive)
- Our own SyncThing replacement (leverage SyncThing)
- FUSE virtual filesystem (symlinks + ignore lists work)
- Multiple stored formats per system (one canonical format that works everywhere)
