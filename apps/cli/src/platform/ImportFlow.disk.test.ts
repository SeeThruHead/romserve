import {
  GameCatalog,
  type ImportOutcome,
  type Sha1 as CatalogSha1,
  SystemSlug,
  TagString
} from "@romserve/catalog"
import {
  AbsolutePath,
  type CasWriteItem,
  CasWriter,
  ContainerReader,
  HasherLive,
  Sha1
} from "@romserve/store"
import { type Classifier, ImportFlow } from "@romserve/workflows"
import { Effect, Exit, Layer } from "effect"
import { createHash, randomBytes } from "node:crypto"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import * as ChdmanExtractor from "./ChdmanExtractor.ts"
import * as NodeFiles from "./NodeFiles.ts"

const FIXTURES_DIR = path.resolve(
  fileURLToPath(import.meta.url),
  "../../../test/fixtures/import-roms"
)

const sha1Of = async (p: string): Promise<string> => {
  const hash = createHash("sha1")
  hash.update(await fs.readFile(p))
  return hash.digest("hex")
}

let tmpRoot: string
let storeRoot: string

beforeEach(async () => {
  tmpRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), `import-flow-${randomBytes(4).toString("hex")}-`)
  )
  storeRoot = path.join(tmpRoot, "store")
})

afterEach(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true })
})

type PersistCall = ReadonlyArray<ImportOutcome>

const sha1sOf = (os: ReadonlyArray<ImportOutcome>): Set<string> => new Set(os.map((o) => o.sha1))

const recordingGameCatalog = (
  calls: Array<PersistCall>,
  behavior: "ok" | "fail" = "ok"
): Layer.Layer<GameCatalog> =>
  Layer.succeed(GameCatalog, {
    persistImport: (outcomes) =>
      behavior === "fail"
        ? Effect.die(new Error("persist failed"))
        : Effect.sync(() => {
          calls.push(outcomes)
        }),
    listUnmatched: () => Effect.succeed([]),
    proposeMatch: () => Effect.die("unused"),
    confirmMatch: () => Effect.die("unused"),
    confirmStandalone: () => Effect.die("unused"),
    tag: () => Effect.die("unused")
  })

const failingGameCatalog = (): Layer.Layer<GameCatalog> =>
  Layer.succeed(GameCatalog, {
    persistImport: () => Effect.die("persist failed"),
    listUnmatched: () => Effect.succeed([]),
    proposeMatch: () => Effect.die("unused"),
    confirmMatch: () => Effect.die("unused"),
    confirmStandalone: () => Effect.die("unused"),
    tag: () => Effect.die("unused")
  })

const buildClassifier = async (): Promise<{
  classify: Classifier
  matchedSha1s: ReadonlyArray<string>
  unmatchedSha1s: ReadonlyArray<string>
  allSha1s: ReadonlyArray<string>
}> => {
  const matchedNames = ["game1.bin", "game2.bin", "game3.bin"]
  const unmatchedNames = ["unk1.bin", "unk2.bin"]
  const matchedSha1s = await Promise.all(
    matchedNames.map((n) => sha1Of(path.join(FIXTURES_DIR, n)))
  )
  const unmatchedSha1s = await Promise.all(
    unmatchedNames.map((n) => sha1Of(path.join(FIXTURES_DIR, n)))
  )
  const gameIdBySha1 = new Map<string, number>(
    matchedSha1s.map((s, i) => [s, 100 + i])
  )
  const classify: Classifier = ({ path: p, hashes }) => {
    const gid = gameIdBySha1.get(hashes.sha1)
    if (gid !== undefined) {
      return {
        _tag: "Matched",
        sha1: hashes.sha1 as CatalogSha1,
        canonicalSha1: hashes.sha1 as CatalogSha1,
        encoding: "raw",
        canonicalName: `Game ${gid} (World)`,
        system: SystemSlug.make("snes"),
        sourcePath: p,
        sizeBytes: hashes.sizeBytes,
        tags: [TagString.make("source:no-intro")]
      }
    }
    return {
      _tag: "Unmatched",
      sha1: hashes.sha1 as CatalogSha1,
      canonicalSha1: hashes.sha1 as CatalogSha1,
      encoding: "raw",
      sourcePath: p,
      system: SystemSlug.make("snes"),
      sizeBytes: hashes.sizeBytes,
      proposedTags: []
    }
  }
  return {
    classify,
    matchedSha1s,
    unmatchedSha1s,
    allSha1s: [...matchedSha1s, ...unmatchedSha1s]
  }
}

const makeLayer = (classify: Classifier, catalogLayer: Layer.Layer<GameCatalog>) =>
  ImportFlow.layer({ classify }).pipe(
    Layer.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer))),
    Layer.provide(
      ContainerReader.layer.pipe(
        Layer.provide(Layer.mergeAll(NodeFiles.layer, ChdmanExtractor.layer))
      )
    ),
    Layer.provide(
      CasWriter.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
        Layer.provide(
          Layer.mergeAll(NodeFiles.layer, HasherLive.pipe(Layer.provide(NodeFiles.layer)))
        )
      )
    ),
    Layer.provide(catalogLayer)
  )

describe("ImportFlow.importDirectory", () => {
  test("end-to-end: CAS and persistImport receive all outcomes correctly", async () => {
    const { classify, matchedSha1s, unmatchedSha1s, allSha1s } = await buildClassifier()
    const calls: Array<PersistCall> = []
    const layer = makeLayer(classify, recordingGameCatalog(calls))

    await Effect.runPromise(
      Effect.gen(function*() {
        const flow = yield* ImportFlow
        yield* flow.importDirectory(AbsolutePath.make(FIXTURES_DIR))
      }).pipe(Effect.provide(layer))
    )

    // CAS: one blob per unique sha1, sharded correctly.
    const blobPaths = allSha1s.map((sha1) => path.join(storeRoot, sha1.slice(0, 2), sha1))
    const stats = await Promise.all(blobPaths.map((p) => fs.stat(p)))
    stats.forEach((s) => expect(s.isFile()).toBe(true))
    expect(new Set(blobPaths).size).toBe(5)

    // persistImport received 5 outcomes with correct tags and gameId assignment.
    expect(calls).toHaveLength(1)
    const outcomes = calls[0]!
    expect(outcomes).toHaveLength(5)
    const matched = outcomes.filter((o) => o._tag === "Matched")
    const unmatched = outcomes.filter((o) => o._tag === "Unmatched")
    expect(matched).toHaveLength(3)
    expect(unmatched).toHaveLength(2)
    expect(new Set(matched.map((o) => o.sha1))).toEqual(new Set(matchedSha1s))
    expect(new Set(unmatched.map((o) => o.sha1))).toEqual(new Set(unmatchedSha1s))
    matched.forEach((m) => {
      expect(m._tag).toBe("Matched")
      if (m._tag === "Matched") {
        expect(m.canonicalName).toMatch(/^Game \d+ \(World\)$/)
      }
    })
  })

  test("persistImport failure surfaces through the Effect error channel", async () => {
    const { classify } = await buildClassifier()
    const layer = makeLayer(classify, failingGameCatalog())

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const flow = yield* ImportFlow
        yield* flow.importDirectory(AbsolutePath.make(FIXTURES_DIR))
      }).pipe(Effect.provide(layer))
    )

    expect(Exit.isFailure(exit)).toBe(true)
  })

  test("re-running is a no-op: CAS entirely skipped, persistImport called again with same outcomes", async () => {
    const { classify, allSha1s } = await buildClassifier()
    const calls: Array<PersistCall> = []
    const layer = makeLayer(classify, recordingGameCatalog(calls))

    await Effect.runPromise(
      Effect.gen(function*() {
        const flow = yield* ImportFlow
        yield* flow.importDirectory(AbsolutePath.make(FIXTURES_DIR))
        yield* flow.importDirectory(AbsolutePath.make(FIXTURES_DIR))
      }).pipe(Effect.provide(layer))
    )

    // Store still has exactly N blobs after the second run.
    const shardDirs = await fs.readdir(storeRoot)
    const blobCount = (
      await Promise.all(
        shardDirs.map((d) => fs.readdir(path.join(storeRoot, d)))
      )
    ).flat().length
    expect(blobCount).toBe(allSha1s.length)

    // persistImport called twice with identical outcome sets.
    expect(calls).toHaveLength(2)
    expect(sha1sOf(calls[0]!)).toEqual(sha1sOf(calls[1]!))
  })

  test("scan error on missing directory propagates as typed ImportScanError", async () => {
    const { classify } = await buildClassifier()
    const calls: Array<PersistCall> = []
    const layer = makeLayer(classify, recordingGameCatalog(calls))
    const missing = path.join(tmpRoot, "does-not-exist")

    const exit = await Effect.runPromiseExit(
      Effect.gen(function*() {
        const flow = yield* ImportFlow
        yield* flow.importDirectory(AbsolutePath.make(missing))
      }).pipe(Effect.provide(layer))
    )

    expect(Exit.isFailure(exit)).toBe(true)
    expect(calls).toHaveLength(0)
    await expect(fs.access(storeRoot)).rejects.toThrow()
  })
})

describe("two encodings of one game in a single import", () => {
  // The catalog keeps one rom row, so writing both blobs would leave the store
  // holding bytes nothing references.
  test("only one blob is written to the store", async () => {
    const written: Array<string> = []
    const recordingCas: Layer.Layer<CasWriter> = Layer.succeed(CasWriter, {
      write: () => Effect.die("unused"),
      writeAll: (items: ReadonlyArray<CasWriteItem>) =>
        Effect.sync(() => {
          items.forEach((item) => written.push(item.sha1))
          return items.map((item) => ({
            _tag: "Written" as const,
            path: AbsolutePath.make(`/store/${item.sha1}`)
          }))
        })
    })

    const oneGame = Sha1.make("c".repeat(40))
    const classify: Classifier = ({ hashes }) => ({
      _tag: "Unmatched",
      sha1: hashes.sha1,
      canonicalSha1: oneGame,
      encoding: "raw",
      system: SystemSlug.make("snes"),
      sourcePath: AbsolutePath.make("/x"),
      sizeBytes: hashes.sizeBytes,
      proposedTags: []
    })

    const calls: Array<PersistCall> = []
    await Effect.runPromise(
      Effect.gen(function*() {
        const flow = yield* ImportFlow
        yield* flow.importDirectory(AbsolutePath.make(FIXTURES_DIR))
      }).pipe(
        Effect.provide(
          ImportFlow.layer({ classify }).pipe(
            Layer.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer))),
            Layer.provide(
              ContainerReader.layer.pipe(
                Layer.provide(Layer.mergeAll(NodeFiles.layer, ChdmanExtractor.layer))
              )
            ),
            Layer.provide(recordingCas),
            Layer.provide(recordingGameCatalog(calls))
          )
        )
      ) as Effect.Effect<void>
    )

    expect(new Set(written).size).toBe(written.length)
    expect(written).toHaveLength(1)
  })
})
