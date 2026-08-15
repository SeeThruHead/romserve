import { SystemSlug } from "@romserve/catalog"
import { CollectionId, SmartCollection, SmartCollectionRepository } from "@romserve/collections"
import { AbsolutePath } from "@romserve/store"
import { Effect, Layer, Schema } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"
import { persistentImport } from "./import.ts"
import type { ProjectConfig } from "./project.ts"
import { previewProjection, runProjection } from "./project.ts"
import { humanBytes } from "./renderProjection.ts"

const fixtures = path.resolve(import.meta.dirname, "../../test/fixtures")
const romsDir = AbsolutePath.make(path.resolve(fixtures, "roms"))
// This DAT names a real system slug, so the classifier lands a roms row; the
// other fixture catalog names "Test System", which is nobody's SystemSlug.
const catalogDir = AbsolutePath.make(path.resolve(fixtures, "persistent-catalog/dats"))

let tmp = ""
let config: ProjectConfig = { db: "", storeRoot: "", stagingRoot: "" }
let targetPath = ""

const collectionFile = (materialization: "virtual" | "materialized"): string => {
  const file = path.join(tmp, "collection.json")
  fs.writeFileSync(
    file,
    JSON.stringify({
      id: 1,
      name: "everything",
      query: { filters: [], operators: [] },
      sourceId: null,
      layout: {
        defaults: {
          folderTemplate: "{system}/",
          filenameTemplate: "{title}.{ext}",
          allowedFormats: null,
          convertFrom: null
        },
        systems: {},
        systemAliases: {},
        ordinalFolders: false,
        sidecars: [],
        sanitize: "none"
      },
      path: targetPath,
      materialization,
      seed: 1,
      systemWeights: {},
      genreWeights: {}
    })
  )
  return file
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-cli-project-"))
  targetPath = path.join(tmp, "card")
  config = {
    db: path.join(tmp, "catalog.db"),
    storeRoot: path.join(tmp, "store"),
    stagingRoot: path.join(tmp, "staging")
  }
})

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const importFixtures = () =>
  Effect.runPromise(
    persistentImport(romsDir, {
      storeRoot: AbsolutePath.make(config.storeRoot),
      db: AbsolutePath.make(config.db),
      catalogDir,
      system: SystemSlug.make("snes")
    }) as Effect.Effect<void>
  )

// The same path `romserve collection create` takes: read the JSON file, decode
// it, upsert it. The command itself is a Command.make wrapper over these lines.
const createCollection = (
  materialization: "virtual" | "materialized" = "virtual"
): Promise<void> =>
  Effect.runPromise(
    Effect.gen(function*() {
      const contents = JSON.parse(fs.readFileSync(collectionFile(materialization), "utf8"))
      const decoded = yield* Schema.decodeUnknownEffect(SmartCollection)(contents)
      const repository = yield* SmartCollectionRepository
      yield* repository.upsert(decoded)
    }).pipe(
      Effect.provide(
        SmartCollectionRepository.Default.pipe(
          Layer.provide(Migrator.layer),
          Layer.provideMerge(Database.layer({ filename: config.db }))
        )
      )
    ) as Effect.Effect<void>
  )

describe("humanBytes", () => {
  test("scales to the largest unit that fits", () => {
    expect(humanBytes(0)).toBe("0 B")
    expect(humanBytes(512)).toBe("512 B")
    expect(humanBytes(2048)).toBe("2.0 KiB")
    expect(humanBytes(5 * 1024 * 1024)).toBe("5.0 MiB")
  })
})

describe("project --dry-run", () => {
  test("prints the tree and totals, and writes nothing", async () => {
    await importFixtures()
    await createCollection()

    const output = await Effect.runPromise(
      previewProjection(CollectionId.make(1), config) as Effect.Effect<string>
    )

    expect(output).toContain(targetPath)
    expect(output).toContain("game(s) resolved")
    expect(output).toMatch(/\d+ file\(s\)/)
    expect(fs.existsSync(targetPath)).toBe(false)
  })

  test("a preview needs no target and no writer at all", async () => {
    await importFixtures()
    await createCollection("materialized")

    // No rsync, no ProjectionFs, no card: the query is answered from the
    // catalog alone. That is the whole point of the dry run.
    const output = await Effect.runPromise(
      previewProjection(CollectionId.make(1), config) as Effect.Effect<string>
    )

    expect(output).toContain("collection 1")
    expect(fs.existsSync(targetPath)).toBe(false)
  })
})

describe("project", () => {
  test("without --dry-run it writes a real projection", async () => {
    await importFixtures()
    await createCollection()

    const output = await Effect.runPromise(
      runProjection(CollectionId.make(1), config) as Effect.Effect<string>
    )

    expect(output).toContain("written")
    expect(fs.existsSync(targetPath)).toBe(true)
    const written = fs.readdirSync(targetPath, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isSymbolicLink())
    expect(written.length).toBeGreaterThan(0)
  })

  test("a missing collection is reported, not a crash", async () => {
    await importFixtures()

    const failure = await Effect.runPromise(
      Effect.flip(runProjection(CollectionId.make(99), config) as Effect.Effect<string, Error>)
    )

    expect(String(failure)).toContain("99")
  })
})

describe("collection ids from argv", () => {
  test("zero and negatives are refused before they reach a query", async () => {
    const { collectionIdOf } = await import("./paths.ts")
    const refused = await Effect.runPromise(Effect.flip(collectionIdOf(0)))
    expect(refused.message).toContain("positive integers")
  })
})
