import { catalogMigrations } from "@romserve/catalog"
import type {
  CollectionId,
  Layout,
  LibraryEntry,
  MaterializedCollectionRow
} from "@romserve/collections"
import {
  collectionsMigrations,
  Library,
  SmartCollectionEngine,
  SmartCollections
} from "@romserve/collections"
import { MemoryProjectionFs, SymlinkProjection } from "@romserve/projection"
import { Effect, Layer } from "effect"
import * as Tracer from "effect/Tracer"
import { describe, expect, test } from "vitest"
import { projectCollection } from "./ProjectCollectionFlow.ts"
import * as TestDatabase from "./testDatabase.test-support.ts"
import {
  AbsolutePath,
  ByteSize,
  PathTemplate,
  Region,
  RomFormat,
  Seed,
  Sha1,
  SystemSlug
} from "./values.ts"

type Recorded = {
  readonly name: string
  readonly attributes: ReadonlyMap<string, unknown>
}

const recordingTracer = (
  recorded: Array<Recorded>
): Layer.Layer<never> =>
  Layer.succeed(
    Tracer.Tracer,
    Tracer.make({
      span: (options) => {
        const attributes = new Map<string, unknown>()
        recorded.push({ name: options.name, attributes })
        return {
          _tag: "Span",
          spanId: `span-${recorded.length}`,
          traceId: "trace",
          name: options.name,
          sampled: options.sampled,
          parent: options.parent,
          annotations: options.annotations,
          links: options.links,
          status: { _tag: "Started", startTime: options.startTime },
          kind: options.kind,
          attributes,
          attribute: (key: string, value: unknown) => {
            attributes.set(key, value)
          },
          event: () => {},
          addLinks: () => {},
          end: () => {}
        } satisfies Tracer.Span
      }
    })
  )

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

const collection: MaterializedCollectionRow = {
  id: 1 as CollectionId,
  name: "traced",
  query: { filters: [], operators: [] },
  sourceId: null,
  layout,
  path: AbsolutePath.make("/mnt/traced"),
  materialization: "materialized" as const,
  seed: Seed.make(1),
  systemWeights: {},
  genreWeights: {}
}

const entry = (n: number): LibraryEntry => ({
  sha1: Sha1.make(String(n).padStart(40, "0")),
  system: SystemSlug.make("snes"),
  title: `Game ${n}`,
  format: RomFormat.make("sfc"),
  region: Region.make("usa"),
  sizeBytes: ByteSize.make(1024),
  ratings: { igdb: null, moby: null, user: null },
  tags: [],
  favorited: false,
  status: null
})

describe("a full sync is traced", () => {
  const run = async (): Promise<ReadonlyArray<Recorded>> => {
    const recorded: Array<Recorded> = []
    const base = SmartCollectionEngine.layer.pipe(
      Layer.provideMerge(Library.fixed([entry(1), entry(2)])),
      Layer.provideMerge(SmartCollections.layer),
      Layer.provide(TestDatabase.migratorFor({ ...catalogMigrations, ...collectionsMigrations })),
      Layer.provideMerge(TestDatabase.memory)
    )

    await Effect.runPromise(
      Effect.gen(function*() {
        const repository = yield* SmartCollections
        yield* repository.define(collection)
        return yield* projectCollection(1 as CollectionId)
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            base,
            SymlinkProjection.layer({ storeRoot: AbsolutePath.make("/store") }).pipe(
              Layer.provide(MemoryProjectionFs.layer(MemoryProjectionFs.emptyState()))
            )
          )
        ),
        Effect.provide(recordingTracer(recorded)),
        Effect.orDie
      ) as Effect.Effect<unknown>
    )

    return recorded
  }

  test("emits a span for the orchestrator, the engine, and the writer", async () => {
    const names = (await run()).map((span) => span.name)

    expect(names).toContain("workflows/projectCollection")
    expect(names).toContain("collections/SmartCollectionEngine.resolve")
    expect(names).toContain("targets/SymlinkProjection.reconcile")
  })

  // The span still names the repository, because that is what actually ran.
  // It is an implementation detail of collections and nobody outside asserts on
  // it — this test lives in the orchestrator only because that is where a whole
  // projection can be run.
  test("the collection lookup is traced", async () => {
    const names = (await run()).map((span) => span.name)
    expect(names).toContain("collections/SmartCollectionRepository.findById")
  })

  test("the orchestrator span carries counts", async () => {
    const recorded = await run()
    const sync = recorded.find((span) => span.name === "workflows/projectCollection.run")

    expect(sync).toBeDefined()
    expect(sync!.attributes.get("projection.resolved")).toBe(2)
    expect(sync!.attributes.get("projection.planned")).toBe(2)
  })

  test("collection.id propagates to spans beneath the flow", async () => {
    const recorded = await run()
    const annotated = recorded.filter((span) => span.attributes.get("collection.id") === 1)

    expect(annotated.length).toBeGreaterThan(1)
  })

  test("the writer reports counts rather than one span per file", async () => {
    const recorded = await run()
    const writer = recorded.filter((span) => span.name.startsWith("targets/"))

    expect(writer).toHaveLength(1)
  })
})
