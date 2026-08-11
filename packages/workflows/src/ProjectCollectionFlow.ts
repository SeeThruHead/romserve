import type { CollectionId, DroppedEntry } from "@romserve/collections"
import { SmartCollectionEngine, SmartCollectionRepository } from "@romserve/collections"
import { Count } from "@romserve/kernel"
import type { AbsolutePath } from "@romserve/kernel"
import type { ProjectionReport } from "@romserve/targets"
import { ProjectionWriter } from "@romserve/targets"
import { Data, Effect, Option } from "effect"
import type { PlannedCollision, ProjectionPlan, SkippedCandidate } from "./planProjection.ts"
import { planProjection } from "./planProjection.ts"

export class CollectionMissing extends Data.TaggedError("CollectionMissing")<{
  readonly id: CollectionId
}> {
  override get message(): string {
    return `collection ${this.id} does not exist`
  }
}

export type ProjectionOutcome = {
  readonly collectionId: CollectionId
  readonly path: AbsolutePath
  readonly resolved: Count
  readonly report: ProjectionReport
  readonly skipped: ReadonlyArray<SkippedCandidate>
  /** Games a size budget excluded. Silence here would read as "everything fit". */
  readonly dropped: ReadonlyArray<DroppedEntry>
  readonly collisions: ReadonlyArray<PlannedCollision>
}

const runProjection = Effect.fn("workflows/projectCollection.run")(function*(id: CollectionId) {
  const repository = yield* SmartCollectionRepository
  const engine = yield* SmartCollectionEngine
  const writer = yield* ProjectionWriter

  const found = yield* repository.findById(id)
  const collection = yield* Option.match(found, {
    onNone: () => Effect.fail(new CollectionMissing({ id })),
    onSome: (row) => Effect.succeed(row)
  })

  const resolved = yield* engine.resolve(id)
  const { collisions, skipped, specs } = planProjection(resolved.entries, collection.layout)
  const report = yield* writer.reconcile(collection.path, specs)

  yield* Effect.annotateCurrentSpan({
    "projection.resolved": resolved.entries.length,
    "projection.dropped": resolved.dropped.length,
    "projection.planned": specs.length,
    "projection.skipped": skipped.length,
    "projection.collisions": collisions.length
  })

  return {
    collectionId: id,
    path: collection.path,
    resolved: Count.make(resolved.entries.length),
    report,
    skipped,
    dropped: resolved.dropped,
    collisions
  } satisfies ProjectionOutcome
})

export type ProjectionPreview = {
  readonly collectionId: CollectionId
  readonly path: AbsolutePath
  readonly resolved: Count
  readonly dropped: ReadonlyArray<DroppedEntry>
  readonly plan: ProjectionPlan
}

/**
 * Everything projectCollection does except the writing. It requires no
 * ProjectionWriter at all, which is the point: answering "what would this query
 * produce" must not need a card plugged in.
 */
const runPreview = Effect.fn("workflows/previewCollection.run")(function*(id: CollectionId) {
  const repository = yield* SmartCollectionRepository
  const engine = yield* SmartCollectionEngine

  const found = yield* repository.findById(id)
  const collection = yield* Option.match(found, {
    onNone: () => Effect.fail(new CollectionMissing({ id })),
    onSome: (row) => Effect.succeed(row)
  })

  const resolved = yield* engine.resolve(id)
  const plan = planProjection(resolved.entries, collection.layout)

  yield* Effect.annotateCurrentSpan({
    "projection.resolved": resolved.entries.length,
    "projection.dropped": resolved.dropped.length,
    "projection.planned": plan.specs.length,
    "projection.skipped": plan.skipped.length,
    "projection.collisions": plan.collisions.length
  })

  return {
    collectionId: id,
    path: collection.path,
    resolved: Count.make(resolved.entries.length),
    dropped: resolved.dropped,
    plan
  } satisfies ProjectionPreview
})

export const previewCollection = (id: CollectionId) =>
  runPreview(id).pipe(
    Effect.annotateSpans("collection.id", id),
    Effect.withSpan("workflows/previewCollection")
  )

export const projectCollection = (id: CollectionId) =>
  runProjection(id).pipe(
    Effect.annotateSpans("collection.id", id),
    Effect.withSpan("workflows/projectCollection")
  )
