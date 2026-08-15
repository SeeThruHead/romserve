import { Effect, Layer } from "effect"
import type { ProjectionEntry } from "./ProjectionFs.ts"
import { ProjectionFs } from "./ProjectionFs.ts"
import {
  chunk,
  CHUNK_SIZE,
  partitionCollisions,
  type ProjectionFailure,
  ProjectionWriter
} from "./ProjectionWriter.ts"
import type { FailedSpec, LinkSpec, ProjectionReport } from "./schema/projection.ts"
import type { Sha1 } from "./values.ts"
import { AbsolutePath, Count } from "./values.ts"

export type SymlinkProjectionConfig = {
  readonly storeRoot: AbsolutePath
}

// Joined here rather than with node:path: a domain that imports a platform
// module has decided what platform it runs on. Two segments and a separator do
// not need one.
const blobPath = (storeRoot: AbsolutePath, sha1: Sha1): AbsolutePath =>
  AbsolutePath.make(`${storeRoot.replace(/\/+$/, "")}/${sha1.slice(0, 2)}/${sha1}`)

type Existing = ReadonlyMap<string, ProjectionEntry>

const alreadyCorrect = (
  existing: Existing,
  spec: LinkSpec,
  storeRoot: AbsolutePath
): boolean => {
  const current = existing.get(spec.name)
  return current?._tag === "Link" && current.target === blobPath(storeRoot, spec.sha1)
}

const occupied = (existing: Existing, spec: LinkSpec): boolean =>
  existing.get(spec.name)?._tag === "Foreign"

export const writeLinks = (
  config: SymlinkProjectionConfig,
  root: AbsolutePath,
  specs: ReadonlyArray<LinkSpec>,
  shouldPrune: boolean
): Effect.Effect<ProjectionReport, ProjectionFailure, ProjectionFs> =>
  Effect.gen(function*() {
    const filesystem = yield* ProjectionFs

    yield* filesystem.ensureDirectory(root)

    const { failed: collisions, unique } = partitionCollisions(specs)
    const existing: Existing = new Map(
      (yield* filesystem.read(root)).map((entry) => [entry.name, entry] as const)
    )

    const occupiedFailures: ReadonlyArray<FailedSpec> = unique
      .filter((spec) => occupied(existing, spec))
      .map((spec) => ({
        spec,
        reason: "occupied-by-real-file" as const,
        detail: "a regular file already occupies this name; refusing to overwrite"
      }))

    const unchanged = unique.filter((spec) => alreadyCorrect(existing, spec, config.storeRoot))
    const toWrite = unique.filter((spec) =>
      !occupied(existing, spec) && !alreadyCorrect(existing, spec, config.storeRoot)
    )

    const outcomes = (yield* Effect.forEach(
      chunk(toWrite, CHUNK_SIZE),
      (batch) =>
        filesystem.link(
          root,
          batch.map((spec) => ({ name: spec.name, target: blobPath(config.storeRoot, spec.sha1) }))
        )
    )).flat()

    const byName = new Map(toWrite.map((spec) => [spec.name, spec] as const))
    const writeFailures: ReadonlyArray<FailedSpec> = outcomes.flatMap((outcome) => {
      if (outcome._tag !== "Failed") return []
      const spec = byName.get(outcome.name)
      return spec === undefined
        ? []
        : [{ spec, reason: "write-failed" as const, detail: outcome.detail }]
    })

    const wanted = new Set(unique.map((spec) => spec.name))
    const stale = Array.from(existing.values())
      .filter((entry) => entry._tag === "Link" && !wanted.has(entry.name))
      .map((entry) => entry.name)

    const removed = shouldPrune ? yield* filesystem.remove(root, stale) : 0

    return {
      created: Count.make(outcomes.filter((outcome) => outcome._tag === "Created").length),
      unchanged: Count.make(unchanged.length),
      removed: Count.make(removed),
      failed: [...collisions, ...occupiedFailures, ...writeFailures]
    }
  })

const reportSpan = (
  root: AbsolutePath,
  specs: ReadonlyArray<LinkSpec>,
  effect: Effect.Effect<ProjectionReport, ProjectionFailure, ProjectionFs>
): Effect.Effect<ProjectionReport, ProjectionFailure, ProjectionFs> =>
  effect.pipe(
    Effect.tap((report) =>
      Effect.annotateCurrentSpan({
        "projection.path": root,
        "projection.requested": specs.length,
        "projection.chunks": Math.ceil(specs.length / CHUNK_SIZE),
        "projection.created": report.created,
        "projection.unchanged": report.unchanged,
        "projection.removed": report.removed,
        "projection.failed": report.failed.length
      })
    )
  )

export const layer = (
  config: SymlinkProjectionConfig
): Layer.Layer<ProjectionWriter, never, ProjectionFs> =>
  Layer.effect(ProjectionWriter)(
    Effect.gen(function*() {
      const filesystem = yield* ProjectionFs

      const run = (
        root: AbsolutePath,
        specs: ReadonlyArray<LinkSpec>,
        shouldPrune: boolean
      ): Effect.Effect<ProjectionReport, ProjectionFailure> =>
        reportSpan(root, specs, writeLinks(config, root, specs, shouldPrune)).pipe(
          Effect.provideService(ProjectionFs, filesystem)
        )

      return {
        project: (root, specs) =>
          run(root, specs, false).pipe(Effect.withSpan("targets/SymlinkProjection.project")),
        reconcile: (root, desired) =>
          run(root, desired, true).pipe(Effect.withSpan("targets/SymlinkProjection.reconcile"))
      }
    })
  )
