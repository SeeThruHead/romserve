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
import {
  type CasIoError,
  type CasVerifyError,
  CasWriter,
  type FileHashes,
  Hasher,
  type HasherError
} from "@romserve/core"
import { AbsolutePath } from "@romserve/kernel"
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
  | Schema.SchemaError
  | SqlError

export type HashedFile = {
  readonly path: AbsolutePath
  readonly hashes: FileHashes
}

export type Classifier = (hashed: HashedFile) => ImportOutcome

export class ImportScanError extends Data.TaggedError("ImportScanError")<{
  readonly path: AbsolutePath
  readonly cause: unknown
}> {}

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
  ): Layer.Layer<ImportFlow, never, Hasher | CasWriter | GameCatalog> {
    return Layer.effect(ImportFlow)(
      Effect.gen(function*() {
        const hasher = yield* Hasher
        const cas = yield* CasWriter
        const catalog = yield* GameCatalog

        return {
          importDirectory: (dir: AbsolutePath) =>
            Effect.gen(function*() {
              const files = yield* walkFiles(dir)
              const hashed = yield* Effect.forEach(
                files,
                (p) => Effect.map(hasher.hashFile(p), (hashes) => ({ path: p, hashes })),
                { concurrency: 4 }
              )
              const outcomes = hashed.map(config.classify)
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
