import type { AbsolutePath } from "@romserve/kernel"
import { Count, RelativePath } from "@romserve/kernel"
import { Duration, Effect, Layer } from "effect"
import type { ProjectionEntry } from "./ProjectionFs.ts"
import { ProjectionFs } from "./ProjectionFs.ts"
import { partitionCollisions, ProjectionFailure, ProjectionWriter } from "./ProjectionWriter.ts"
import type { RsyncFailure } from "./Rsync.ts"
import { Rsync } from "./Rsync.ts"
import type { LinkSpec, ProjectionReport } from "./schema/projection.ts"
import { writeLinks } from "./SymlinkProjection.ts"

export type RsyncProjectionConfig = {
  readonly storeRoot: AbsolutePath
  /** Where the named tree is built before rsync moves it. Persists between runs. */
  readonly stagingRoot: AbsolutePath
}

/**
 * Dropped in every target we write, and copied along with everything else. Its
 * absence from a non-empty folder is what stops `--delete` from emptying a card
 * full of somebody else's files.
 */
export const MARKER = RelativePath.make(".romserve-projection")

/** Every SD card in the fleet is FAT32, which stores mtimes to 2 seconds. */
const MODIFY_WINDOW = Duration.seconds(2)

const refuseUnlessOurs = (
  target: AbsolutePath,
  entries: ReadonlyArray<ProjectionEntry>
): Effect.Effect<void, ProjectionFailure> =>
  entries.length === 0 || entries.some((entry) => entry.name === MARKER)
    ? Effect.void
    : Effect.fail(
      new ProjectionFailure({
        path: target,
        reason: "not-a-projection",
        detail:
          `${target} holds files and no ${MARKER}; refusing to delete from a folder romserve did not write`
      })
    )

// ProjectionWriter's error channel is for conditions that stop the whole run,
// which is every RsyncFailure. The rsync reason and exit code survive in detail.
const asProjectionFailure = (target: AbsolutePath, cause: RsyncFailure): ProjectionFailure =>
  new ProjectionFailure({ path: target, reason: "unwritable", detail: cause.message })

export const layer = (
  config: RsyncProjectionConfig
): Layer.Layer<ProjectionWriter, never, ProjectionFs | Rsync> =>
  Layer.effect(ProjectionWriter)(
    Effect.gen(function*() {
      const filesystem = yield* ProjectionFs
      const rsync = yield* Rsync

      const run = (
        target: AbsolutePath,
        specs: ReadonlyArray<LinkSpec>,
        shouldPrune: boolean
      ): Effect.Effect<ProjectionReport, ProjectionFailure> =>
        Effect.gen(function*() {
          const { failed: collisions, unique } = partitionCollisions(specs)

          yield* filesystem.ensureDirectory(target)
          // Read before the marker is written, or the guard would always pass.
          yield* Effect.when(
            filesystem.read(target).pipe(
              Effect.flatMap((entries) => refuseUnlessOurs(target, entries))
            ),
            Effect.succeed(shouldPrune)
          )
          yield* filesystem.write(target, MARKER, "")

          // The staging tree is how the rename is expressed: rsync has no
          // per-file rename, so the source it copies must already carry the
          // projected names. Reconciling it rather than rebuilding it keeps a
          // second run cheap.
          const staged = yield* writeLinks(config, config.stagingRoot, unique, true)

          const moved = yield* rsync.run({
            source: config.stagingRoot,
            destination: target,
            deleteExtraneous: shouldPrune,
            // The staging entries are symlinks into the CAS; the card needs bytes.
            followSymlinks: true,
            modifyWindow: MODIFY_WINDOW,
            dryRun: false,
            // The marker is ours, not the collection's: rsync must neither copy
            // it nor count it, and --delete must leave it alone.
            exclude: [MARKER]
          }).pipe(Effect.mapError((cause) => asProjectionFailure(target, cause)))

          return {
            created: Count.make(moved.transferred),
            unchanged: Count.make(Math.max(unique.length - moved.transferred, 0)),
            removed: Count.make(moved.deleted),
            failed: [...collisions, ...staged.failed]
          }
        }).pipe(Effect.provideService(ProjectionFs, filesystem))

      return {
        project: (target, specs) =>
          run(target, specs, false).pipe(
            Effect.withSpan("targets/RsyncProjection.project")
          ),
        reconcile: (target, desired) =>
          run(target, desired, true).pipe(
            Effect.withSpan("targets/RsyncProjection.reconcile")
          )
      }
    })
  )
