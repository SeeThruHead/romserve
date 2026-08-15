import {
  catalogMigrations,
  GameCatalog,
  ImportReviewRepository,
  RomRepository,
  RomTagRepository,
  SystemSlug as CatalogSystem
} from "@romserve/catalog"
import {
  collectionsMigrations,
  Library,
  PathTemplate,
  Seed,
  SmartCollectionEngine,
  SmartCollectionRepository,
  SystemSlug
} from "@romserve/collections"
import type { CollectionId, Layout, VirtualCollectionRow } from "@romserve/collections"
import { AbsolutePath, CasWriter, ContainerReader, HasherLive } from "@romserve/store"
import { CatalogLibrary, type Classifier, ImportFlow } from "@romserve/workflows"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as ChdmanExtractor from "./ChdmanExtractor.ts"
import * as NodeFiles from "./NodeFiles.ts"
import * as TestDatabase from "./testDatabase.ts"

const FIXTURES = AbsolutePath.make(
  path.resolve(fileURLToPath(import.meta.url), "../../../test/fixtures/import-roms")
)

let tmp = ""

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-catalog-library-"))
})

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

// Everything the fixture directory holds is a snes rom as far as the catalog is
// concerned; identification is the DAT catalog's job and is tested there.
const classify: Classifier = ({ hashes, path: source }) => ({
  _tag: "Unmatched",
  sha1: hashes.sha1,
  canonicalSha1: hashes.sha1,
  encoding: "raw",
  sourcePath: source,
  system: CatalogSystem.make("snes"),
  sizeBytes: hashes.sizeBytes,
  proposedTags: []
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

const collection: VirtualCollectionRow = {
  id: 1 as CollectionId,
  name: "everything snes",
  query: { filters: [{ _tag: "System", systems: [SystemSlug.make("snes")] }], operators: [] },
  sourceId: null,
  layout,
  path: AbsolutePath.make("/mnt/card"),
  materialization: "virtual",
  seed: Seed.make(1),
  systemWeights: {},
  genreWeights: {}
}

const database = TestDatabase
  .migratorFor({ ...catalogMigrations, ...collectionsMigrations })
  .pipe(Layer.provideMerge(TestDatabase.memory))

const repositories = Layer.mergeAll(
  RomRepository.Default,
  RomTagRepository.Default,
  ImportReviewRepository.Default
)

const stack = Layer.mergeAll(
  CatalogLibrary.layer,
  GameCatalog.Default.pipe(Layer.provide(repositories)),
  SmartCollectionRepository.Default
).pipe(Layer.provide(database))

const importThenAsk = <A, E>(
  effect: Effect.Effect<A, E, Library | SmartCollectionEngine | SmartCollectionRepository>
) =>
  Effect.runPromise(
    Effect.gen(function*() {
      const flow = yield* ImportFlow
      yield* flow.importDirectory(FIXTURES)
      return yield* effect
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          SmartCollectionEngine.Default,
          ImportFlow.layer({ classify }).pipe(
            Layer.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer))),
            Layer.provide(
              ContainerReader.layer.pipe(
                Layer.provide(Layer.mergeAll(NodeFiles.layer, ChdmanExtractor.layer))
              )
            ),
            Layer.provide(
              ContainerReader.layer.pipe(
                Layer.provide(Layer.mergeAll(NodeFiles.layer, ChdmanExtractor.layer))
              )
            ),
            Layer.provide(
              CasWriter.layer({ storeRoot: AbsolutePath.make(path.join(tmp, "store")) }).pipe(
                Layer.provide(
                  Layer.mergeAll(NodeFiles.layer, HasherLive.pipe(Layer.provide(NodeFiles.layer)))
                )
              )
            )
          )
        ).pipe(Layer.provideMerge(stack))
      )
    ) as Effect.Effect<A, E>
  )

describe("CatalogLibrary", () => {
  test("an imported directory becomes library entries", async () => {
    const entries = await importThenAsk(
      Effect.gen(function*() {
        const library = yield* Library
        return yield* library.entries()
      })
    )

    expect(entries).toHaveLength(fs.readdirSync(FIXTURES).length)
    expect(entries.every((entry) => entry.system === "snes")).toBe(true)
  })

  // Nothing writes a games row yet, so every title comes off the filename.
  test("a rom with no game row still appears, titled from its filename", async () => {
    const entries = await importThenAsk(
      Effect.gen(function*() {
        const library = yield* Library
        return yield* library.entries()
      })
    )

    expect(entries.map((entry) => entry.title).toSorted()).toEqual(
      fs.readdirSync(FIXTURES).map((name) => path.basename(name, path.extname(name))).toSorted()
    )
    expect(entries.every((entry) => entry.favorited === false)).toBe(true)
    expect(entries.every((entry) => entry.status === null)).toBe(true)
  })

  test("region is null until an import writes a region tag", async () => {
    const entries = await importThenAsk(
      Effect.gen(function*() {
        const library = yield* Library
        return yield* library.entries()
      })
    )

    expect(entries.every((entry) => entry.region === null)).toBe(true)
    expect(entries.every((entry) => entry.tags.length === 0)).toBe(true)
  })

  test("a collection resolves against the imported catalog end to end", async () => {
    const resolved = await importThenAsk(
      Effect.gen(function*() {
        const repository = yield* SmartCollectionRepository
        yield* repository.upsert(collection)
        const engine = yield* SmartCollectionEngine
        return yield* engine.resolve(1 as CollectionId)
      })
    )

    expect(resolved.entries.length).toBe(fs.readdirSync(FIXTURES).length)
  })
})
