import {
  canonicalSystem,
  DatCatalog,
  DatCatalogLive,
  GameCatalog,
  GameRepository,
  GameTagRepository,
  ImportReviewRepository,
  RomRepository,
  RomTagRepository,
  systemForDat,
  TagString
} from "@romserve/catalog"
import type { DatName, SystemSlug } from "@romserve/catalog"
import { RelativePath } from "@romserve/projection"
import { AbsolutePath, CasWriter, ContainerReader, Hasher, HasherLive } from "@romserve/store"
import type { Sha1 } from "@romserve/store"
import { type Classifier, ImportFlow } from "@romserve/workflows"
import { Console, Effect, Layer, Option } from "effect"
import * as Argument from "effect/unstable/cli/Argument"
import * as Command from "effect/unstable/cli/Command"
import * as Flag from "effect/unstable/cli/Flag"
import { mkdir, readdir } from "node:fs/promises"
import { basename, dirname, join, relative } from "node:path"
import * as ChdmanExtractor from "../platform/ChdmanExtractor.ts"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"
import * as NodeDatSource from "../platform/NodeDatSource.ts"
import * as NodeFiles from "../platform/NodeFiles.ts"
import { defaultDb, defaultStoreRoot } from "./paths.ts"

type PlanCommon = {
  readonly filename: string
  readonly sourcePath: AbsolutePath
  readonly sha1: Sha1
  readonly casPath: RelativePath
}

export type MatchedPlan = PlanCommon & {
  readonly _tag: "Matched"
  readonly datName: DatName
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
          const match = catalog.identify(hashes)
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
// Every outcome is emitted as Unmatched: no workflow seeds `games` rows from
// DATs yet, so there is no gameId to hand over. The DAT lookup still runs, and
// what it finds is recorded as a tag; what it cannot do is decide the system.
// ---------------------------------------------------------------------------

/**
 * The imported system is a fallback, not the answer: a file the DATs identify
 * knows better than the folder it was sitting in. A DAT we cannot place falls
 * back too, rather than overriding with nothing.
 */
export const buildClassifier = (
  catalog: DatCatalog["Service"],
  system: SystemSlug
): Classifier =>
({ container, hashes, path }) => {
  // The file on disk is the blob; what is inside it is the game. For a raw rom
  // those are the same bytes, so the two hashes agree.
  const identity = container._tag === "Archive" ? container.hashes : hashes
  // The store hands back its own shape; the catalog wants its own. Converting
  // between two domains' models is exactly what a shell is for.
  const match = catalog.identify({
    sha1: identity.sha1,
    crc32: identity.crc32,
    md5: identity.md5
  })

  const common = {
    sha1: hashes.sha1,
    canonicalSha1: identity.sha1,
    encoding: container._tag === "Archive" ? container.encoding : ("raw" as const),
    sourcePath: path,
    sizeBytes: identity.sizeBytes
  }

  if (Option.isNone(match)) {
    return { _tag: "Unmatched", ...common, system, proposedTags: [] }
  }

  return {
    _tag: "Matched",
    ...common,
    system: systemForDat(match.value.datName) ?? system,
    canonicalName: match.value.game.name,
    tags: [TagString.make("source:dat")]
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
  readonly system: SystemSlug
}

export const persistentImport = (
  romsDir: AbsolutePath,
  config: PersistentImportConfig
): Effect.Effect<void, unknown> =>
  Effect.gen(function*() {
    yield* Effect.promise(() => mkdir(dirname(config.db), { recursive: true }))
    yield* Effect.promise(() => mkdir(config.storeRoot, { recursive: true }))

    const datCatalog = yield* DatCatalog
    const classify = buildClassifier(datCatalog, config.system)

    const persistentLayer = ImportFlow.layer({ classify }).pipe(
      Layer.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer))),
      Layer.provide(
        ContainerReader.layer.pipe(
          Layer.provide(Layer.mergeAll(NodeFiles.layer, ChdmanExtractor.layer))
        )
      ),
      Layer.provide(
        CasWriter.layer({ storeRoot: config.storeRoot }).pipe(
          Layer.provide(
            Layer.mergeAll(NodeFiles.layer, HasherLive.pipe(Layer.provide(NodeFiles.layer)))
          )
        )
      ),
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
  }).pipe(
    Effect.provide(DatCatalogLive.pipe(Layer.provide(NodeDatSource.layer(config.catalogDir))))
  )

// ---------------------------------------------------------------------------
// Effect CLI command
// ---------------------------------------------------------------------------

const romsDirArg = Argument.directory("dir", { mustExist: true }).pipe(
  Argument.withDescription("Directory of ROM files to scan.")
)

const catalogFlag = Flag.directory("catalog", { mustExist: true }).pipe(
  Flag.withDescription("DAT catalog directory (defaults to bundled dats/)."),
  Flag.optional
)

const systemFlag = Flag.string("system").pipe(
  Flag.withDescription(
    "System these roms belong to (defaults to the name of the directory being imported)."
  ),
  Flag.optional
)

/**
 * The system is the importer's to decide, not the DAT's. The user's collection
 * is organised by slug already, so the directory name is right almost always,
 * and `--system` covers when it is not.
 */
const systemFor = (
  dir: AbsolutePath,
  override: Option.Option<string>
): Effect.Effect<SystemSlug, Error> => {
  const raw = Option.getOrElse(override, () => basename(dir))
  const system = canonicalSystem(raw)
  return system === null
    ? Effect.fail(
      new Error(
        `"${raw}" is not a system romserve knows. Pass --system with one of the EmulationStation names, e.g. --system snes.`
      )
    )
    : Effect.succeed(system)
}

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
    db: dbFlag,
    system: systemFlag
  },
  ({ catalog, db, dir: rawDir, dryRun, storeRoot, system }) => {
    const dir = AbsolutePath.make(rawDir)
    const catalogDir = Option.getOrElse(catalog, NodeDatSource.packagedDatsDir)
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
            Layer.mergeAll(
              DatCatalogLive.pipe(Layer.provide(NodeDatSource.layer(catalogDir))),
              HasherLive.pipe(Layer.provide(NodeFiles.layer))
            )
          )
        )
      )
    }
    return traced(Effect.gen(function*() {
      const slug = yield* systemFor(dir, system)
      yield* persistentImport(dir, {
        storeRoot: AbsolutePath.make(storeRoot),
        db: AbsolutePath.make(db),
        catalogDir: AbsolutePath.make(catalogDir),
        system: slug
      })
      yield* Console.log(
        `Imported ${dir} as ${slug} → store=${storeRoot}, db=${db}.`
      )
    }))
  }
)
