import { DatCatalogLive } from "@romserve/catalog"
import { HasherLive } from "@romserve/core"
import { Database } from "bun:sqlite"
import { Effect } from "effect"
import { randomBytes } from "node:crypto"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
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

const snapshotDb = async (filename: string): Promise<Buffer> => fs.readFile(filename)

const listStore = async (root: string): Promise<ReadonlyArray<string>> => {
  const entries: Array<string> = []
  const shards = await fs.readdir(root)
  for (const shard of shards.toSorted()) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- sequential by design: parallel recursion exhausts file descriptors on large libraries
    const names = await fs.readdir(path.join(root, shard))
    for (const n of names.toSorted()) entries.push(`${shard}/${n}`)
  }
  return entries
}

describe("persistentImport", () => {
  test("writes CAS blobs for every outcome and populates roms + import_review", async () => {
    await Effect.runPromise(
      persistentImport(ROMS_DIR, { storeRoot, db: dbPath, catalogDir: CATALOG_DIR })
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
      expect(roms).toEqual([
        { sha1: HELLO_SHA1, system: "snes", game_id: null }
      ])

      const reviews = db.query("SELECT sha1 FROM import_review ORDER BY sha1").all() as Array<{
        sha1: string
      }>
      expect(reviews.map((r) => r.sha1).toSorted()).toEqual([HELLO_SHA1, UNKNOWN_SHA1].toSorted())
    } finally {
      db.close()
    }
  })

  test("re-running is idempotent: byte-identical DB + identical CAS listing", async () => {
    await Effect.runPromise(
      persistentImport(ROMS_DIR, { storeRoot, db: dbPath, catalogDir: CATALOG_DIR })
    )
    const firstStore = await listStore(storeRoot)
    const firstDb = await snapshotDb(dbPath)

    await Effect.runPromise(
      persistentImport(ROMS_DIR, { storeRoot, db: dbPath, catalogDir: CATALOG_DIR })
    )
    const secondStore = await listStore(storeRoot)
    const secondDb = await snapshotDb(dbPath)

    expect(secondStore).toEqual(firstStore)
    expect(secondDb.equals(firstDb)).toBe(true)
  })
})

describe("dryRunImport", () => {
  test("does not create any files under storeRoot or a db", async () => {
    await Effect.runPromise(
      dryRunImport(ROMS_DIR).pipe(
        Effect.provide(DatCatalogLive(CATALOG_DIR)),
        Effect.provide(HasherLive)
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
