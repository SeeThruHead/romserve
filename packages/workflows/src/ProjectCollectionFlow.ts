import type { CollectionId } from "@romserve/collections"
import { SmartCollectionEngine, SmartCollectionRepository } from "@romserve/collections"
import { Count } from "@romserve/kernel"
import type { AbsolutePath } from "@romserve/kernel"
import type { ProjectionReport } from "@romserve/targets"
import { ProjectionWriter } from "@romserve/targets"
import { Data, Effect, Option } from "effect"
import type { PlannedCollision, SkippedCandidate } from "./planProjection.ts"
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

  const candidates = yield* engine.resolve(id)
  const { collisions, skipped, specs } = planProjection(candidates, collection.layout)
  const report = yield* writer.reconcile(collection.path, specs)

  yield* Effect.annotateCurrentSpan({
    "projection.resolved": candidates.length,
    "projection.planned": specs.length,
    "projection.skipped": skipped.length,
    "projection.collisions": collisions.length
  })

  return {
    collectionId: id,
    path: collection.path,
    resolved: Count.make(candidates.length),
    report,
    skipped,
    collisions
  } satisfies ProjectionOutcome
})

export const projectCollection = (id: CollectionId) =>
  runProjection(id).pipe(
    Effect.annotateSpans("collection.id", id),
    Effect.withSpan("workflows/projectCollection")
  )
