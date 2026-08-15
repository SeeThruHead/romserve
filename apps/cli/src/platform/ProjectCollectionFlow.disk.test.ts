// Projects onto a real disk, so it belongs to the shell that supplies the disk.
import * as NodeChildProcessSpawner from "@effect/platform-node-shared/NodeChildProcessSpawner"
import * as NodeFileSystem from "@effect/platform-node-shared/NodeFileSystem"
import * as NodePath from "@effect/platform-node-shared/NodePath"
import {
  collectionsMigrations,
  Count,
  Library,
  PathTemplate,
  Rating,
  Region,
  RomFormat,
  Seed,
  SmartCollectionEngine,
  SmartCollectionRepository,
  SystemSlug
} from "@romserve/collections"
import type {
  CollectionId,
  Layout,
  LibraryEntry,
  MaterializedCollectionRow
} from "@romserve/collections"
import {
  MemoryProjectionFs,
  RsyncBinary,
  RsyncProjection,
  SymlinkProjection
} from "@romserve/projection"
import type { ProjectionWriter } from "@romserve/projection"
import { AbsolutePath, ByteSize, Sha1 } from "@romserve/store"
import { projectCollection } from "@romserve/workflows"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as NodeProjectionFs from "./NodeProjectionFs.ts"
import * as TestDatabase from "./testDatabase.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const entry = (n: number, overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  sha1: sha(n),
  system: SystemSlug.make("snes"),
  title: `Game ${n}`,
  format: RomFormat.make("sfc"),
  region: Region.make("usa"),
  sizeBytes: ByteSize.make(1024),
  ratings: { igdb: Rating.make(10 - (n % 10)), moby: null, user: null },
  tags: [],
  favorited: false,
  status: null,
  ...overrides
})

const layout: Layout = {
  defaults: {
    folderTemplate: PathTemplate.make("{system}/"),
    filenameTemplate: PathTemplate.make("{title}.{ext}"),
    allowedFormats: null,
    convertFrom: null
  },
  systems: {},
  systemAliases: {},
  ordinalFolders: false,
  sidecars: [],
  sanitize: "none"
}

const collection = (
  targetPath: string,
  overrides: Partial<MaterializedCollectionRow> = {}
): MaterializedCollectionRow => ({
  id: 1 as CollectionId,
  name: "test",
  query: { filters: [], operators: [] },
  sourceId: null,
  layout,
  path: AbsolutePath.make(targetPath),
  materialization: "materialized" as const,
  seed: Seed.make(1),
  systemWeights: {},
  genreWeights: {},
  ...overrides
})

let tmp = ""
let storeRoot = ""
let targetPath = ""

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-sync-"))
  storeRoot = path.join(tmp, "store")
  targetPath = path.join(tmp, "target")
  fs.mkdirSync(storeRoot, { recursive: true })
})

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true })
})

const seedBlob = (n: number): void => {
  const dir = path.join(storeRoot, sha(n).slice(0, 2))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, sha(n)), `blob ${n}`)
}

const base = (entries: ReadonlyArray<LibraryEntry>) =>
  SmartCollectionEngine.Default.pipe(
    Layer.provideMerge(Library.fixed(entries)),
    Layer.provideMerge(SmartCollectionRepository.Default),
    Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
    Layer.provideMerge(TestDatabase.memory)
  )

const run = <A, E>(
  entries: ReadonlyArray<LibraryEntry>,
  rows: ReadonlyArray<MaterializedCollectionRow>,
  writer: Layer.Layer<ProjectionWriter>,
  effect: Effect.Effect<A, E, SmartCollectionEngine | SmartCollectionRepository | ProjectionWriter>
) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository
      yield* Effect.forEach(rows, (row) => repository.upsert(row))
      return yield* effect
    }).pipe(
      Effect.provide(Layer.mergeAll(base(entries), writer))
    ) as Effect.Effect<A, E>
  )

const rsync = RsyncBinary.layer.pipe(
  Layer.provide(
    NodeChildProcessSpawner.layer.pipe(
      Layer.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))
    )
  )
)

const virtual = () =>
  SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
    Layer.provide(NodeProjectionFs.layer)
  )

const materialized = () =>
  RsyncProjection.layer({
    storeRoot: AbsolutePath.make(storeRoot),
    stagingRoot: AbsolutePath.make(path.join(tmp, "staging"))
  }).pipe(Layer.provide(Layer.mergeAll(NodeProjectionFs.layer, rsync)))

// The abstraction proof: one body, one Layer swap. A virtual projection leaves
// links into the CAS, a materialized one leaves the bytes; the flow cannot tell.
describe.each([["virtual", virtual], ["materialized", materialized]])(
  "projectCollection (%s)",
  (_name, writer) => {
    test("resolves, renders, and writes every resolved game", async () => {
      const entries = [
        entry(1),
        entry(2, { system: SystemSlug.make("gb"), format: RomFormat.make("gb") })
      ]
      entries.forEach((c) => seedBlob(Number(c.sha1)))

      const outcome = await run(
        entries,
        [collection(targetPath)],
        writer(),
        projectCollection(1 as CollectionId)
      )

      expect(outcome.resolved).toBe(2)
      expect(outcome.report.created).toBe(2)
      expect(outcome.report.failed).toEqual([])
      expect(fs.existsSync(path.join(targetPath, "snes", "Game 1.sfc"))).toBe(true)
      expect(fs.existsSync(path.join(targetPath, "gb", "Game 2.gb"))).toBe(true)
    })

    test("a rerun writes nothing", async () => {
      const entries = [entry(1)]
      entries.forEach((c) => seedBlob(Number(c.sha1)))
      const rows = [collection(targetPath)]

      await run(entries, rows, writer(), projectCollection(1 as CollectionId))
      const second = await run(entries, rows, writer(), projectCollection(1 as CollectionId))

      expect(second.report.created).toBe(0)
    })
  }
)

describe("projectCollection", () => {
  test("resolves, renders, and writes a projection", async () => {
    const entries = [
      entry(1),
      entry(2, { system: SystemSlug.make("gb"), format: RomFormat.make("gb") })
    ]
    entries.forEach((c) => seedBlob(Number(c.sha1)))

    const outcome = await run(
      entries,
      [collection(targetPath)],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    expect(outcome.resolved).toBe(2)
    expect(outcome.report.created).toBe(2)
    expect(outcome.report.failed).toEqual([])
    expect(outcome.collisions).toEqual([])
    expect(outcome.path).toBe(targetPath)
  })

  test("re-running is a no-op", async () => {
    const entries = [entry(1), entry(2)]
    entries.forEach((c) => seedBlob(Number(c.sha1)))
    const rows = [collection(targetPath)]

    const first = await run(
      entries,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )
    const second = await run(
      entries,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    expect(first.report.created).toBe(2)
    expect(second.report.created).toBe(0)
    expect(second.report.unchanged).toBe(2)
    expect(second.report.removed).toBe(0)
  })

  test("the query drives what lands in the folder", async () => {
    const entries = [
      entry(1, { system: SystemSlug.make("snes") }),
      entry(2, { system: SystemSlug.make("gb"), format: RomFormat.make("gb") })
    ]
    entries.forEach((c) => seedBlob(Number(c.sha1)))

    const rows = [
      collection(targetPath, {
        query: { filters: [{ _tag: "System", systems: [SystemSlug.make("snes")] }], operators: [] }
      })
    ]

    const outcome = await run(
      entries,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    expect(outcome.report.created).toBe(1)
    expect(fs.readdirSync(targetPath)).toEqual(["snes"])
    expect(fs.readdirSync(path.join(targetPath, "snes"))).toEqual(["Game 1.sfc"])
  })

  test("dropping a game from the query prunes it from the folder", async () => {
    const entries = [entry(1), entry(2)]
    entries.forEach((c) => seedBlob(Number(c.sha1)))

    await run(
      entries,
      [collection(targetPath)],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    const narrowed = await run(
      entries,
      [
        collection(targetPath, {
          query: { filters: [], operators: [{ _tag: "TopN", n: Count.make(1), perSystem: false }] }
        })
      ],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    expect(narrowed.report.removed).toBe(1)
    expect(fs.readdirSync(path.join(targetPath, "snes"))).toHaveLength(1)
  })

  test("render-time skips are reported without failing the sync", async () => {
    const entries = [entry(1), entry(2, { format: RomFormat.make("zip") })]
    seedBlob(1)

    const restricted: Layout = {
      ...layout,
      defaults: { ...layout.defaults, allowedFormats: [RomFormat.make("sfc")], convertFrom: null }
    }

    const outcome = await run(
      entries,
      [collection(targetPath, { layout: restricted })],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(NodeProjectionFs.layer)
      ),
      projectCollection(1 as CollectionId)
    )

    expect(outcome.report.created).toBe(1)
    expect(outcome.skipped).toHaveLength(1)
    expect(outcome.skipped[0]!.reason).toBe("format-not-allowed")
  })

  test("a missing collection fails with a typed error", async () => {
    const exit = await Effect.runPromiseExit(
      projectCollection(99 as CollectionId).pipe(
        Effect.provide(
          Layer.mergeAll(
            base([]),
            SymlinkProjection.layer({ storeRoot: AbsolutePath.make("/store") }).pipe(
              Layer.provide(MemoryProjectionFs.layer(MemoryProjectionFs.emptyState()))
            )
          )
        )
      ) as Effect.Effect<unknown, unknown>
    )

    expect(exit._tag).toBe("Failure")
    if (exit._tag === "Failure") {
      expect(String(exit.cause)).toContain("does not exist")
    }
  })
})
