import { CatalogEntries, SystemSlug } from "@romserve/catalog"
import { Library } from "@romserve/collections"
import { AbsolutePath } from "@romserve/store"
import { CatalogLibrary } from "@romserve/workflows"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"
import { persistentImport } from "./import.ts"

// hello.txt is in the fixture DAT as "Hello World (World)". Its filename is
// not, which is the whole point: a DAT is consulted so that the projection is
// named what No-Intro calls the game, not what the file happened to be called.
const fixtures = path.resolve(import.meta.dirname, "../../test/fixtures")
const romsDir = AbsolutePath.make(path.resolve(fixtures, "roms"))
const catalogDir = AbsolutePath.make(path.resolve(fixtures, "persistent-catalog/dats"))

let tmp = ""

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "romserve-title-"))
})

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const titles = async (): Promise<ReadonlyArray<string>> => {
  const db = path.join(tmp, "catalog.db")
  await Effect.runPromise(
    persistentImport(romsDir, {
      storeRoot: AbsolutePath.make(path.join(tmp, "store")),
      db: AbsolutePath.make(db),
      catalogDir,
      system: SystemSlug.make("snes")
    }) as Effect.Effect<void>
  )

  const entries = await Effect.runPromise(
    Effect.gen(function*() {
      const library = yield* Library
      return yield* library.entries()
    }).pipe(
      Effect.provide(
        CatalogLibrary.layer.pipe(
          Layer.provide(CatalogEntries.layer),
          Layer.provide(Migrator.layer),
          Layer.provideMerge(Database.layer({ filename: db }))
        )
      )
    ) as unknown as Effect.Effect<ReadonlyArray<{ title: string }>>
  )

  return entries.map((entry) => entry.title).toSorted()
}

describe("titles", () => {
  test("an identified rom is titled what the DAT calls it", async () => {
    expect(await titles()).toContain("Hello World (World)")
  })

  test("a rom no DAT knows keeps its filename", async () => {
    expect(await titles()).toContain("unknown")
  })
})
