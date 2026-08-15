// ImportFlow — top-level orchestrator for directory imports.
//
// Pipeline: scan → hash → classify → CAS write → persist.
//
// Transaction boundary: GameCatalog.persistImport wraps its writes in
// sql.withTransaction (atomic DB batch). CAS writes happen BEFORE the
// transaction, on the filesystem, and are NOT rolled back on DB failure.
// This is safe because CAS is content-addressed and idempotent: an orphan
// blob left after a rollback is byte-identical to the blob a successful
// retry would produce, so re-running the import simply reuses it.

import { GameCatalog, type ImportOutcome } from "@romserve/catalog"
import { AbsolutePath } from "@romserve/kernel"
import {
  type CasIoError,
  type CasVerifyError,
  CasWriter,
  type ContainerError,
  ContainerReader,
  type ContainerReading,
  type FileHashes,
  Hasher,
  type HasherError
} from "@romserve/store"
import { Context, Data, Effect, Layer } from "effect"
import type * as Schema from "effect/Schema"
import type { SqlError } from "effect/unstable/sql/SqlError"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

export type ImportFlowError =
  | ImportScanError
  | HasherError
  | CasVerifyError
  | CasIoError
  | ContainerError
  | Schema.SchemaError
  | SqlError

export type HashedFile = {
  readonly path: AbsolutePath
  readonly hashes: FileHashes
  /**
   * What the file turns out to be: the bytes themselves, or an archive holding
   * them. Read here rather than in the classifier, which is a pure function of
   * what it is given.
   */
  readonly container: ContainerReading
}

export type Classifier = (hashed: HashedFile) => ImportOutcome

export class ImportScanError extends Data.TaggedError("ImportScanError")<{
  readonly path: AbsolutePath
  readonly cause: unknown
}> {}

/**
 * One game, one blob. A directory holding both a rom and a zip of the same rom
 * yields two outcomes with one canonical identity; the catalog keeps one row, so
 * writing both blobs would leave the store holding bytes nothing references.
 *
 * The first is kept, which makes the choice a function of the walk order rather
 * than of chance. Choosing by preferred encoding is a later concern — there is
 * no preference to consult yet.
 */
const firstOfEachGame = (
  outcomes: ReadonlyArray<ImportOutcome>
): ReadonlyArray<ImportOutcome> =>
  Array.from(
    outcomes.reduce((kept, outcome) => {
      if (!kept.has(outcome.canonicalSha1)) kept.set(outcome.canonicalSha1, outcome)
      return kept
    }, new Map<string, ImportOutcome>()).values()
  )

const walkFiles = (
  root: AbsolutePath
): Effect.Effect<ReadonlyArray<AbsolutePath>, ImportScanError> =>
  Effect.tryPromise({
    try: async () => {
      const visit = async (dir: string): Promise<Array<AbsolutePath>> => {
        const entries = await readdir(dir, { withFileTypes: true })
        const results = await Promise.all(
          entries.map((ent) => {
            const full = join(dir, ent.name)
            if (ent.isDirectory()) return visit(full)
            if (ent.isFile()) return Promise.resolve([AbsolutePath.make(full)])
            return Promise.resolve([])
          })
        )
        return results.flat()
      }
      const out = await visit(root)
      out.sort()
      return out
    },
    catch: (cause) => new ImportScanError({ path: root, cause })
  })

export class ImportFlow extends Context.Service<ImportFlow, {
  readonly importDirectory: (path: AbsolutePath) => Effect.Effect<void, ImportFlowError>
}>()("workflows/ImportFlow") {
  static layer(
    config: { readonly classify: Classifier }
  ): Layer.Layer<ImportFlow, never, Hasher | CasWriter | GameCatalog | ContainerReader> {
    return Layer.effect(ImportFlow)(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        const cas = yield* CasWriter
        const containers = yield* ContainerReader
        const catalog = yield* GameCatalog

        return {
          importDirectory: (dir: AbsolutePath) =>
            Effect.gen(function*() {
              const files = yield* walkFiles(dir)
              const hashed = yield* Effect.forEach(
                files,
                (p) =>
                  Effect.all({
                    path: Effect.succeed(p),
                    hashes: hasher.hashFile(p),
                    container: containers.read(p)
                  }),
                { concurrency: 4 }
              )
              const outcomes = firstOfEachGame(hashed.map(config.classify))
              yield* cas.writeAll(
                outcomes.map((o) => ({ sourcePath: AbsolutePath.make(o.sourcePath), sha1: o.sha1 }))
              )
              yield* catalog.persistImport(outcomes)
            })
        }
      })
    )
  }
}
