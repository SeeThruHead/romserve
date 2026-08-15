import { DatCatalogLive, SystemSlug } from "@romserve/catalog"
import { AbsolutePath, HasherLive } from "@romserve/store"
import { Database } from "bun:sqlite"
import { Effect, Layer } from "effect"
import { randomBytes } from "node:crypto"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as NodeDatSource from "../platform/NodeDatSource.ts"
import * as NodeFiles from "../platform/NodeFiles.ts"
import { dryRunImport, persistentImport } from "./import.ts"

const FIXTURES = path.resolve(import.meta.dirname, "../../test/fixtures")
const ROMS_DIR = path.resolve(FIXTURES, "roms")
const CATALOG_DIR = path.resolve(FIXTURES, "persistent-catalog/dats")

const HELLO_SHA1 = "22596363b3de40b06f981fb85d82312e8c0ed511"
const UNKNOWN_SHA1 = "ade7e8ecbe4f01ef3dd7b5631cf37e9dbea8c4d6"

let tmpRoot: string
let storeRoot: string
let dbPath: string

beforeEach(async () => {
  tmpRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), `cli-import-${randomBytes(4).toString("hex")}-`)
  )
  storeRoot = path.join(tmpRoot, "store")
  dbPath = path.join(tmpRoot, "catalog.db")
})

afterEach(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true })
})

const blobPathFor = (sha1: string): string => path.join(storeRoot, sha1.slice(0, 2), sha1)

const snapshotDb = (filename: string): Record<string, ReadonlyArray<unknown>> => {
  const db = new Database(filename, { readonly: true })
  try {
    const tables = db
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all()
    return Object.fromEntries(
      tables.map(({ name }) => [name, db.query(`SELECT * FROM "${name}"`).all()])
    )
  } finally {
    db.close()
  }
}

const listStore = async (root: string): Promise<ReadonlyArray<string>> => {
  const shards = await fs.readdir(root)
  const nested = await Promise.all(
    shards.toSorted().map(async (shard) => {
      const names = await fs.readdir(path.join(root, shard))
      return names.toSorted().map((name) => `${shard}/${name}`)
    })
  )
  return nested.flat()
}

describe("persistentImport", () => {
  test("writes CAS blobs for every outcome and populates roms + import_review", async () => {
    await Effect.runPromise(
      persistentImport(AbsolutePath.make(ROMS_DIR), {
        storeRoot: AbsolutePath.make(storeRoot),
        db: AbsolutePath.make(dbPath),
        catalogDir: AbsolutePath.make(CATALOG_DIR),
        system: SystemSlug.make("snes")
      })
    )

    expect((await fs.stat(blobPathFor(HELLO_SHA1))).isFile()).toBe(true)
    expect((await fs.stat(blobPathFor(UNKNOWN_SHA1))).isFile()).toBe(true)

    const db = new Database(dbPath, { readonly: true })
    try {
      const roms = db.query("SELECT sha1, system, game_id FROM roms ORDER BY sha1").all() as Array<{
        sha1: string
        system: string
        game_id: number | null
      }>
      const sizes = db.query("SELECT sha1, size_bytes FROM roms").all() as Array<{
        sha1: string
        size_bytes: number
      }>
      // A size budget cannot fit a card out of roms that all weigh nothing.
      expect(sizes.every((r) => r.size_bytes > 0)).toBe(true)

      // Every scanned file, identified or not. Failing to match a DAT is a
      // fact about the DATs, not a reason to lose the rom.
      expect(roms.toSorted((a, b) => a.sha1.localeCompare(b.sha1))).toEqual(
        [
          { sha1: HELLO_SHA1, system: "snes", game_id: null },
          { sha1: UNKNOWN_SHA1, system: "snes", game_id: null }
        ].toSorted((a, b) => a.sha1.localeCompare(b.sha1))
      )

      const reviews = db.query("SELECT sha1 FROM import_review ORDER BY sha1").all() as Array<{
        sha1: string
      }>
      // Review is for what could not be identified. hello.txt is in the DAT,
      // so it is catalogued and nothing is asked of the user.
      expect(reviews.map((r) => r.sha1)).toEqual([UNKNOWN_SHA1])
    } finally {
      db.close()
    }
  })

  test("re-running is idempotent: identical rows in every table + identical CAS listing", async () => {
    await Effect.runPromise(
      persistentImport(AbsolutePath.make(ROMS_DIR), {
        storeRoot: AbsolutePath.make(storeRoot),
        db: AbsolutePath.make(dbPath),
        catalogDir: AbsolutePath.make(CATALOG_DIR),
        system: SystemSlug.make("snes")
      })
    )
    const firstStore = await listStore(storeRoot)
    const firstDb = snapshotDb(dbPath)

    await Effect.runPromise(
      persistentImport(AbsolutePath.make(ROMS_DIR), {
        storeRoot: AbsolutePath.make(storeRoot),
        db: AbsolutePath.make(dbPath),
        catalogDir: AbsolutePath.make(CATALOG_DIR),
        system: SystemSlug.make("snes")
      })
    )
    const secondStore = await listStore(storeRoot)
    const secondDb = snapshotDb(dbPath)

    expect(secondStore).toEqual(firstStore)
    expect(secondDb).toEqual(firstDb)
  })
})

describe("dryRunImport", () => {
  test("does not create any files under storeRoot or a db", async () => {
    await Effect.runPromise(
      dryRunImport(AbsolutePath.make(ROMS_DIR)).pipe(
        Effect.provide(DatCatalogLive.pipe(Layer.provide(NodeDatSource.layer(CATALOG_DIR)))),
        Effect.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer)))
      )
    )
    await expect(fs.access(storeRoot)).rejects.toThrow()
    await expect(fs.access(dbPath)).rejects.toThrow()
  })
})

describe("import command flags", () => {
  test("source declares --dry-run, --store-root, --db with descriptions", async () => {
    const src = await fs.readFile(
      path.resolve(import.meta.dirname, "import.ts"),
      "utf8"
    )
    expect(src).toMatch(/Flag\.boolean\("dry-run"\)[\s\S]*?Flag\.withDescription\(/)
    expect(src).toMatch(/"store-root"[\s\S]*?Flag\.withDescription\(/)
    expect(src).toMatch(/"db"[\s\S]*?Flag\.withDescription\(/)
  })
})
