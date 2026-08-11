import {
  CandidateSource,
  collectionsMigrations,
  SmartCollectionEngine,
  SmartCollectionRepository,
  TestDatabase
} from "@romserve/collections"
import type {
  Candidate,
  CollectionId,
  Layout,
  MaterializedCollectionRow
} from "@romserve/collections"
import {
  AbsolutePath,
  ByteSize,
  Count,
  PathTemplate,
  Rating,
  Region,
  RomFormat,
  Seed,
  Sha1,
  SystemSlug
} from "@romserve/kernel"
import type { ProjectionWriter } from "@romserve/targets"
import { MemoryProjection, SymlinkProjection } from "@romserve/targets"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import { projectCollection } from "./ProjectCollectionFlow.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const candidate = (n: number, overrides: Partial<Candidate> = {}): Candidate => ({
  sha1: sha(n),
  system: SystemSlug.make("snes"),
  title: `Game ${n}`,
  format: RomFormat.make("sfc"),
  region: Region.make("usa"),
  sizeBytes: ByteSize.make(1024),
  ratingIgdb: Rating.make(10 - (n % 10)),
  ratingMoby: null,
  ratingUser: null,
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

const base = (candidates: ReadonlyArray<Candidate>) =>
  SmartCollectionEngine.Default.pipe(
    Layer.provideMerge(CandidateSource.fromArray(candidates)),
    Layer.provideMerge(SmartCollectionRepository.Default),
    Layer.provideMerge(TestDatabase.migratorFor(collectionsMigrations)),
    Layer.provideMerge(TestDatabase.memory)
  )

const run = <A, E>(
  candidates: ReadonlyArray<Candidate>,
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
      Effect.provide(Layer.mergeAll(base(candidates), writer))
    ) as Effect.Effect<A, E>
  )

describe("projectCollection", () => {
  const writers = [
    {
      name: "SymlinkProjection",
      make: () => SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) })
    },
    {
      name: "MemoryProjection",
      make: () => MemoryProjection.layer(MemoryProjection.emptyState())
    }
  ]

  writers.forEach((writer) => {
    test(`resolves, renders, and writes a projection with ${writer.name}`, async () => {
      const candidates = [
        candidate(1),
        candidate(2, { system: SystemSlug.make("gb"), format: RomFormat.make("gb") })
      ]
      candidates.forEach((c) => seedBlob(Number(c.sha1)))

      const outcome = await run(
        candidates,
        [collection(targetPath)],
        writer.make(),
        projectCollection(1 as CollectionId)
      )

      expect(outcome.resolved).toBe(2)
      expect(outcome.report.created).toBe(2)
      expect(outcome.report.failed).toEqual([])
      expect(outcome.collisions).toEqual([])
      expect(outcome.path).toBe(targetPath)
    })
  })

  test("re-running is a no-op", async () => {
    const candidates = [candidate(1), candidate(2)]
    candidates.forEach((c) => seedBlob(Number(c.sha1)))
    const rows = [collection(targetPath)]

    const first = await run(
      candidates,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
      projectCollection(1 as CollectionId)
    )
    const second = await run(
      candidates,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
      projectCollection(1 as CollectionId)
    )

    expect(first.report.created).toBe(2)
    expect(second.report.created).toBe(0)
    expect(second.report.unchanged).toBe(2)
    expect(second.report.removed).toBe(0)
  })

  test("the query drives what lands in the folder", async () => {
    const candidates = [
      candidate(1, { system: SystemSlug.make("snes") }),
      candidate(2, { system: SystemSlug.make("gb"), format: RomFormat.make("gb") })
    ]
    candidates.forEach((c) => seedBlob(Number(c.sha1)))

    const rows = [
      collection(targetPath, {
        query: { filters: [{ _tag: "System", systems: [SystemSlug.make("snes")] }], operators: [] }
      })
    ]

    const outcome = await run(
      candidates,
      rows,
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
      projectCollection(1 as CollectionId)
    )

    expect(outcome.report.created).toBe(1)
    expect(fs.readdirSync(targetPath)).toEqual(["snes"])
    expect(fs.readdirSync(path.join(targetPath, "snes"))).toEqual(["Game 1.sfc"])
  })

  test("dropping a game from the query prunes it from the folder", async () => {
    const candidates = [candidate(1), candidate(2)]
    candidates.forEach((c) => seedBlob(Number(c.sha1)))

    await run(
      candidates,
      [collection(targetPath)],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
      projectCollection(1 as CollectionId)
    )

    const narrowed = await run(
      candidates,
      [
        collection(targetPath, {
          query: { filters: [], operators: [{ _tag: "TopN", n: Count.make(1), perSystem: false }] }
        })
      ],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
      projectCollection(1 as CollectionId)
    )

    expect(narrowed.report.removed).toBe(1)
    expect(fs.readdirSync(path.join(targetPath, "snes"))).toHaveLength(1)
  })

  test("render-time skips are reported without failing the sync", async () => {
    const candidates = [candidate(1), candidate(2, { format: RomFormat.make("zip") })]
    seedBlob(1)

    const restricted: Layout = {
      ...layout,
      defaults: { ...layout.defaults, allowedFormats: [RomFormat.make("sfc")], convertFrom: null }
    }

    const outcome = await run(
      candidates,
      [collection(targetPath, { layout: restricted })],
      SymlinkProjection.layer({ storeRoot: AbsolutePath.make(storeRoot) }),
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
          Layer.mergeAll(base([]), MemoryProjection.layer(MemoryProjection.emptyState()))
        )
      ) as Effect.Effect<unknown, unknown>
    )

    expect(exit._tag).toBe("Failure")
    if (exit._tag === "Failure") {
      expect(String(exit.cause)).toContain("does not exist")
    }
  })
})
