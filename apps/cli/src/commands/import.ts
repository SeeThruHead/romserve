import {
  DatCatalog,
  DatCatalogLive,
  GameCatalog,
  GameRepository,
  GameTagRepository,
  ImportReviewRepository,
  packagedDatsDir,
  RomRepository,
  RomTagRepository,
  SystemSlug
} from "@romserve/catalog"
import { CasWriter, Hasher, HasherLive } from "@romserve/core"
import { AbsolutePath, RelativePath } from "@romserve/kernel"
import type { Sha1 } from "@romserve/kernel"
import { type Classifier, ImportFlow } from "@romserve/workflows"
import { Console, Effect, Layer, Option, Schema } from "effect"
import * as Argument from "effect/unstable/cli/Argument"
import * as Command from "effect/unstable/cli/Command"
import * as Flag from "effect/unstable/cli/Flag"
import { mkdir, readdir } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, relative } from "node:path"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"

type PlanCommon = {
  readonly filename: string
  readonly sourcePath: AbsolutePath
  readonly sha1: Sha1
  readonly casPath: RelativePath
}

export type MatchedPlan = PlanCommon & {
  readonly _tag: "Matched"
  readonly datName: string
  readonly canonicalName: string
}

export type UnknownPlan = PlanCommon & {
  readonly _tag: "Unknown"
}

export type ImportPlan = MatchedPlan | UnknownPlan

const casPathFor = (sha1: Sha1): RelativePath =>
  RelativePath.make(`store/${sha1.slice(0, 2)}/${sha1}`)

const WALK_CONCURRENCY = 8

const walkFiles = (root: AbsolutePath): Effect.Effect<ReadonlyArray<AbsolutePath>> =>
  Effect.promise(() => readdir(root, { withFileTypes: true })).pipe(
    Effect.flatMap((entries) =>
      Effect.forEach(
        entries,
        (entry) => {
          const full = join(root, entry.name)
          if (entry.isDirectory()) return walkFiles(AbsolutePath.make(full))
          return Effect.succeed(entry.isFile() ? [AbsolutePath.make(full)] : [])
        },
        { concurrency: WALK_CONCURRENCY }
      )
    ),
    Effect.map((nested) => nested.flat())
  )

export const dryRunImport = (
  romsDir: AbsolutePath
): Effect.Effect<ReadonlyArray<ImportPlan>, unknown, Hasher | DatCatalog> =>
  Effect.gen(function*() {
    const hasher = yield* Hasher
    const catalog = yield* DatCatalog
    const paths = yield* walkFiles(romsDir)

    return yield* Effect.forEach(paths, (path) =>
      hasher.hashFile(path).pipe(
        Effect.map((hashes): ImportPlan => {
          const filename = relative(romsDir, path)
          const match = catalog.lookupBySha1(hashes.sha1)
          const base = {
            filename,
            sourcePath: path,
            sha1: hashes.sha1,
            casPath: casPathFor(hashes.sha1)
          }
          return Option.isSome(match)
            ? {
              ...base,
              _tag: "Matched",
              datName: match.value.datName,
              canonicalName: match.value.rom.name
            }
            : { ...base, _tag: "Unknown" }
        })
      ))
  })

const pad = (s: string, n: number): string => s.length >= n ? s : s + " ".repeat(n - s.length)

export const renderPlan = (plans: ReadonlyArray<ImportPlan>): string => {
  const cols: ReadonlyArray<[string, (p: ImportPlan) => string]> = [
    ["FILE", (p) => p.filename],
    ["STATUS", (p) => p._tag === "Matched" ? "MATCHED" : "UNKNOWN"],
    ["SHA1", (p) => p.sha1],
    ["SYSTEM", (p) => p._tag === "Matched" ? p.datName : "-"],
    ["CANONICAL", (p) => p._tag === "Matched" ? p.canonicalName : "-"],
    ["CAS PATH", (p) => p.casPath]
  ]
  const widths = cols.map(([header, get]) =>
    Math.max(header.length, ...plans.map((p) => get(p).length))
  )
  const row = (values: Array<string>): string => values.map((v, i) => pad(v, widths[i]!)).join("  ")
  const header = row(cols.map(([h]) => h))
  const divider = widths.map((w) => "-".repeat(w)).join("  ")
  const body = plans.map((p) => row(cols.map(([, get]) => get(p))))
  return [header, divider, ...body].join("\n")
}

// ---------------------------------------------------------------------------
// Persistent import — wires ImportFlow to CAS + sqlite catalog.
//
// The classifier here ignores DAT matches for gameId/tag assignment because
// no workflow yet seeds `games` rows from DATs. Every outcome is emitted as
// Unmatched; the DAT lookup is only used to carry a SystemSlug-validated
// proposedSystem into `roms` for files whose DAT header names a real slug.
// ---------------------------------------------------------------------------

const decodeSystemSlug = Schema.decodeUnknownOption(SystemSlug)

const buildClassifier = (catalog: DatCatalog["Service"]): Classifier => ({ path, hashes }) => {
  const match = catalog.lookupBySha1(hashes.sha1)
  const proposedSystem = Option.isSome(match)
    ? Option.getOrNull(decodeSystemSlug(match.value.datName))
    : null
  return {
    _tag: "Unmatched",
    sha1: hashes.sha1 as Sha1,
    sourcePath: path,
    proposedSystem,
    proposedTags: []
  }
}

const Repositories = Layer.mergeAll(
  RomRepository.Default,
  RomTagRepository.Default,
  GameRepository.Default,
  GameTagRepository.Default,
  ImportReviewRepository.Default
)

export type PersistentImportConfig = {
  readonly storeRoot: AbsolutePath
  readonly db: AbsolutePath
  readonly catalogDir: AbsolutePath
}

export const persistentImport = (
  romsDir: AbsolutePath,
  config: PersistentImportConfig
): Effect.Effect<void, unknown> =>
  Effect.gen(function*() {
    yield* Effect.promise(() => mkdir(dirname(config.db), { recursive: true }))
    yield* Effect.promise(() => mkdir(config.storeRoot, { recursive: true }))

    const datCatalog = yield* DatCatalog
    const classify = buildClassifier(datCatalog)

    const persistentLayer = ImportFlow.layer({ classify }).pipe(
      Layer.provide(HasherLive),
      Layer.provide(CasWriter.layer({ storeRoot: config.storeRoot })),
      Layer.provide(
        GameCatalog.Default.pipe(Layer.provide(Repositories))
      ),
      Layer.provide(Migrator.layer),
      Layer.provide(Database.layer({ filename: config.db }))
    )

    yield* Effect.gen(function*() {
      const flow = yield* ImportFlow
      yield* flow.importDirectory(romsDir)
    }).pipe(Effect.provide(persistentLayer))
  }).pipe(Effect.provide(DatCatalogLive(config.catalogDir)))

// ---------------------------------------------------------------------------
// Effect CLI command
// ---------------------------------------------------------------------------

const defaultStoreRoot = join(homedir(), ".romserve", "store")
const defaultDb = join(homedir(), ".romserve", "catalog.db")

const romsDirArg = Argument.directory("dir", { mustExist: true }).pipe(
  Argument.withDescription("Directory of ROM files to scan.")
)

const catalogFlag = Flag.directory("catalog", { mustExist: true }).pipe(
  Flag.withDescription("DAT catalog directory (defaults to bundled dats/)."),
  Flag.optional
)

const dryRunFlag = Flag.boolean("dry-run").pipe(
  Flag.withDescription("Print the import plan without writing anything.")
)

const storeRootFlag = Flag.directory("store-root").pipe(
  Flag.withDescription(
    `CAS store root directory (default: ${defaultStoreRoot}).`
  ),
  Flag.withDefault(defaultStoreRoot)
)

const dbFlag = Flag.file("db").pipe(
  Flag.withDescription(`Catalog sqlite database file (default: ${defaultDb}).`),
  Flag.withDefault(defaultDb)
)

export const importCommand = Command.make(
  "import",
  {
    dir: romsDirArg,
    catalog: catalogFlag,
    dryRun: dryRunFlag,
    storeRoot: storeRootFlag,
    db: dbFlag
  },
  ({ catalog, db, dir: rawDir, dryRun, storeRoot }) => {
    const dir = AbsolutePath.make(rawDir)
    const catalogDir = Option.getOrElse(catalog, packagedDatsDir)
    const traced = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
      effect.pipe(
        Effect.withSpan("cli/import", {
          attributes: { "import.dir": dir, "import.dryRun": dryRun }
        })
      )

    if (dryRun) {
      return traced(
        Effect.gen(function*() {
          const plan = yield* dryRunImport(dir)
          const matched = plan.filter((p) => p._tag === "Matched").length
          const unknown = plan.length - matched
          yield* Console.log(renderPlan(plan))
          yield* Console.log("")
          yield* Console.log(
            `${plan.length} file(s) scanned — ${matched} matched, ${unknown} unknown (dry-run: no files or catalog entries written).`
          )
        }).pipe(
          Effect.provide(
            Layer.mergeAll(DatCatalogLive(catalogDir), HasherLive)
          )
        )
      )
    }
    return traced(Effect.gen(function*() {
      yield* persistentImport(dir, {
        storeRoot: AbsolutePath.make(storeRoot),
        db: AbsolutePath.make(db),
        catalogDir: AbsolutePath.make(catalogDir)
      })
      yield* Console.log(
        `Imported ${dir} → store=${storeRoot}, db=${db}.`
      )
    }))
  }
)
