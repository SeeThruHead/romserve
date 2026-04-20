import { Console, Effect, Layer, Option } from "effect"
import * as Argument from "effect/unstable/cli/Argument"
import * as Command from "effect/unstable/cli/Command"
import * as Flag from "effect/unstable/cli/Flag"
import { readdir } from "node:fs/promises"
import { join, relative } from "node:path"
import { DatCatalog, DatCatalogLive, packagedDatsDir } from "@romserve/catalog"
import { Hasher, HasherLive } from "@romserve/core"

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

const walkFiles = async (root: string): Promise<string[]> => {
  const out: string[] = []
  const entries = await readdir(root, { withFileTypes: true })
  for (const ent of entries) {
    const full = join(root, ent.name)
    if (ent.isDirectory()) {
      out.push(...(await walkFiles(full)))
    } else if (ent.isFile()) {
      out.push(full)
    }
  }
  return out
}

export const dryRunImport = (
  romsDir: string,
): Effect.Effect<ReadonlyArray<ImportPlan>, unknown, Hasher | DatCatalog> =>
  Effect.gen(function*() {
    const hasher = yield* Hasher
    const catalog = yield* DatCatalog
    const paths = yield* Effect.promise(() => walkFiles(romsDir))
    const plans: ImportPlan[] = []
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
          casPath: casPathFor(hashes.sha1),
        })
      } else {
        plans.push({
          filename,
          sourcePath: path,
          sha1: hashes.sha1,
          status: "UNKNOWN",
          casPath: casPathFor(hashes.sha1),
        })
      }
    }
    return plans
  })

const pad = (s: string, n: number): string =>
  s.length >= n ? s : s + " ".repeat(n - s.length)

export const renderPlan = (plans: ReadonlyArray<ImportPlan>): string => {
  const cols: ReadonlyArray<[string, (p: ImportPlan) => string]> = [
    ["FILE", (p) => p.filename],
    ["STATUS", (p) => p.status],
    ["SHA1", (p) => p.sha1],
    ["SYSTEM", (p) => p.system ?? "-"],
    ["CANONICAL", (p) => p.canonicalName ?? "-"],
    ["CAS PATH", (p) => p.casPath],
  ]
  const widths = cols.map(([header, get]) =>
    Math.max(header.length, ...plans.map((p) => get(p).length)),
  )
  const row = (values: string[]): string =>
    values.map((v, i) => pad(v, widths[i]!)).join("  ")
  const header = row(cols.map(([h]) => h))
  const divider = widths.map((w) => "-".repeat(w)).join("  ")
  const body = plans.map((p) => row(cols.map(([, get]) => get(p))))
  return [header, divider, ...body].join("\n")
}

// ---------------------------------------------------------------------------
// Effect CLI command
// ---------------------------------------------------------------------------

const romsDirArg = Argument.directory("dir", { mustExist: true }).pipe(
  Argument.withDescription("Directory of ROM files to scan."),
)

const catalogFlag = Flag.directory("catalog", { mustExist: true }).pipe(
  Flag.withDescription("DAT catalog directory (defaults to bundled dats/)."),
  Flag.optional,
)

const dryRunFlag = Flag.boolean("dry-run").pipe(
  Flag.withDescription("Print the import plan without writing anything."),
)

export const importCommand = Command.make(
  "import",
  { dir: romsDirArg, catalog: catalogFlag, dryRun: dryRunFlag },
  ({ catalog, dir, dryRun }) =>
    Effect.gen(function*() {
      if (!dryRun) {
        yield* Console.error(
          "Only --dry-run is supported right now. Re-run with --dry-run.",
        )
        return yield* Effect.fail(new Error("write mode not implemented"))
      }
      const plan = yield* dryRunImport(dir)
      const matched = plan.filter((p) => p.status === "MATCHED").length
      const unknown = plan.length - matched
      yield* Console.log(renderPlan(plan))
      yield* Console.log("")
      yield* Console.log(
        `${plan.length} file(s) scanned — ${matched} matched, ${unknown} unknown.`,
      )
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          DatCatalogLive(Option.getOrElse(catalog, packagedDatsDir)),
          HasherLive,
        ),
      ),
    ),
)
