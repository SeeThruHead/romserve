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
  type Sha1,
  SystemSlug
} from "@romserve/catalog"
import { CasWriter, Hasher, HasherLive } from "@romserve/core"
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

export type ImportPlan = {
  readonly filename: string
  readonly sourcePath: string
  readonly sha1: string
  readonly status: "MATCHED" | "UNKNOWN"
  readonly system?: string
  readonly canonicalName?: string
  readonly casPath: string
}

const casPathFor = (sha1: string): string =>
  `store/${sha1.slice(0, 2).toLowerCase()}/${sha1.toLowerCase()}`

const walkFiles = async (root: string): Promise<Array<string>> => {
  const out: Array<string> = []
  const entries = await readdir(root, { withFileTypes: true })
  for (const ent of entries) {
    const full = join(root, ent.name)
    if (ent.isDirectory()) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- sequential by design: parallel recursion exhausts file descriptors on large libraries
      out.push(...(await walkFiles(full)))
    } else if (ent.isFile()) {
      out.push(full)
    }
  }
  return out
}

export const dryRunImport = (
  romsDir: string
): Effect.Effect<ReadonlyArray<ImportPlan>, unknown, Hasher | DatCatalog> =>
  Effect.gen(function*() {
    const hasher = yield* Hasher
    const catalog = yield* DatCatalog
    const paths = yield* Effect.promise(() => walkFiles(romsDir))
    const plans: Array<ImportPlan> = []
    for (const path of paths) {
      const hashes = yield* hasher.hashFile(path)
      const match = catalog.lookupBySha1(hashes.sha1)
      const filename = relative(romsDir, path)
      if (Option.isSome(match)) {
        const m = match.value
        plans.push({
          filename,
          sourcePath: path,
          sha1: hashes.sha1,
          status: "MATCHED",
          system: m.system,
          canonicalName: m.rom.name,
          casPath: casPathFor(hashes.sha1)
        })
      } else {
        plans.push({
          filename,
          sourcePath: path,
          sha1: hashes.sha1,
          status: "UNKNOWN",
          casPath: casPathFor(hashes.sha1)
        })
      }
    }
    return plans
  })

const pad = (s: string, n: number): string => s.length >= n ? s : s + " ".repeat(n - s.length)

export const renderPlan = (plans: ReadonlyArray<ImportPlan>): string => {
  const cols: ReadonlyArray<[string, (p: ImportPlan) => string]> = [
    ["FILE", (p) => p.filename],
    ["STATUS", (p) => p.status],
    ["SHA1", (p) => p.sha1],
    ["SYSTEM", (p) => p.system ?? "-"],
    ["CANONICAL", (p) => p.canonicalName ?? "-"],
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
    ? Option.getOrNull(decodeSystemSlug(match.value.system))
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
  readonly storeRoot: string
  readonly db: string
  readonly catalogDir: string
}

export const persistentImport = (
  romsDir: string,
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
  ({ catalog, db, dir, dryRun, storeRoot }) => {
    const catalogDir = Option.getOrElse(catalog, packagedDatsDir)
    if (dryRun) {
      return Effect.gen(function*() {
        const plan = yield* dryRunImport(dir)
        const matched = plan.filter((p) => p.status === "MATCHED").length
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
    }
    return Effect.gen(function*() {
      yield* persistentImport(dir, { storeRoot, db, catalogDir })
      yield* Console.log(
        `Imported ${dir} → store=${storeRoot}, db=${db}.`
      )
    })
  }
)
