import { Context, Data, Effect, Layer, Option } from "effect"
import { CandidateSource } from "./CandidateSource.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { Candidate } from "./schema/candidate.ts"
import type { SmartCollectionRow } from "./schema/collection.ts"
import type { CollectionId } from "./schema/primitives.ts"
import type { Filter, Operator, QueryNode } from "./schema/query.ts"

export class CollectionCycle extends Data.TaggedError("CollectionCycle")<{
  readonly path: ReadonlyArray<CollectionId>
}> {
  override get message(): string {
    return `collection cycle: ${this.path.join(" -> ")}`
  }
}

export class CollectionNotFound extends Data.TaggedError("CollectionNotFound")<{
  readonly id: CollectionId
}> {
  override get message(): string {
    return `collection ${this.id} not found`
  }
}

const mulberry32 = (seed: number): () => number => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const shuffled = <A>(items: ReadonlyArray<A>, seed: number): ReadonlyArray<A> => {
  const random = mulberry32(seed)
  return items
    .map((item) => ({ item, key: random() }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ item }) => item)
}

const ratingOf = (candidate: Candidate, source: "igdb" | "moby" | "user"): number | null => {
  if (source === "igdb") return candidate.ratingIgdb
  if (source === "moby") return candidate.ratingMoby
  return candidate.ratingUser
}

const byRatingThenSha1 = (a: Candidate, b: Candidate): number => {
  const ra = a.ratingIgdb ?? a.ratingMoby ?? a.ratingUser ?? 0
  const rb = b.ratingIgdb ?? b.ratingMoby ?? b.ratingUser ?? 0
  if (ra !== rb) return rb - ra
  return a.sha1 < b.sha1 ? -1 : a.sha1 > b.sha1 ? 1 : 0
}

const isPinned = (candidate: Candidate): boolean =>
  candidate.favorited || candidate.status === "playing"

const applyLocalFilter = (
  candidates: ReadonlyArray<Candidate>,
  filter: Filter
): ReadonlyArray<Candidate> => {
  switch (filter._tag) {
    case "System":
      return candidates.filter((c) => filter.systems.includes(c.system))
    case "Tag":
      return candidates.filter((c) =>
        filter.mode === "all"
          ? filter.tags.every((t) => c.tags.includes(t))
          : filter.tags.some((t) => c.tags.includes(t))
      )
    case "Rating":
      return candidates.filter((c) => {
        const value = ratingOf(c, filter.source)
        if (value === null) return false
        if (filter.min !== null && value < filter.min) return false
        if (filter.max !== null && value > filter.max) return false
        return true
      })
    case "LibraryStatus":
      return candidates.filter((c) => c.status !== null && filter.statuses.includes(c.status))
    case "Favorited":
      return candidates.filter((c) => c.favorited === filter.value)
    case "NotIn":
      return candidates
  }
}

const takeTopN = (
  candidates: ReadonlyArray<Candidate>,
  n: number,
  perSystem: boolean
): ReadonlyArray<Candidate> => {
  if (!perSystem) return candidates.slice(0, n)
  const counts = new Map<string, number>()
  return candidates.filter((c) => {
    const seen = counts.get(c.system) ?? 0
    if (seen >= n) return false
    counts.set(c.system, seen + 1)
    return true
  })
}

const fitToBudget = (
  candidates: ReadonlyArray<Candidate>,
  bytes: number
): ReadonlyArray<Candidate> =>
  candidates.reduce<{ readonly taken: ReadonlyArray<Candidate>; readonly used: number }>(
    (state, candidate) =>
      state.used + candidate.sizeBytes > bytes
        ? state
        : { taken: [...state.taken, candidate], used: state.used + candidate.sizeBytes },
    { taken: [], used: 0 }
  ).taken

const applyOperator = (
  candidates: ReadonlyArray<Candidate>,
  operator: Operator,
  seed: number
): ReadonlyArray<Candidate> => {
  switch (operator._tag) {
    case "TopN":
      return takeTopN(candidates, operator.n, operator.perSystem)
    case "Fit":
      return fitToBudget(candidates, operator.bytes)
    case "Shuffle": {
      if (!operator.keepPinned) return shuffled(candidates, seed)
      const pinned = candidates.filter(isPinned)
      const rest = candidates.filter((c) => !isPinned(c))
      return [...pinned, ...shuffled(rest, seed)]
    }
  }
}

const excludedIds = (query: QueryNode): ReadonlyArray<CollectionId> =>
  query.filters.flatMap((f) => f._tag === "NotIn" ? [f.collectionId] : [])

export class SmartCollectionEngine extends Context.Service<SmartCollectionEngine, {
  readonly resolve: (
    id: CollectionId
  ) => Effect.Effect<ReadonlyArray<Candidate>, CollectionCycle | CollectionNotFound | Error>
}>()("collections/SmartCollectionEngine") {
  static Default: Layer.Layer<
    SmartCollectionEngine,
    never,
    SmartCollectionRepository | CandidateSource
  > = Layer.effect(SmartCollectionEngine)(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository
      const source = yield* CandidateSource

      const load = (id: CollectionId) =>
        repository.findById(id).pipe(
          Effect.mapError((cause) => cause as Error),
          Effect.flatMap(Option.match({
            onNone: () => Effect.fail(new CollectionNotFound({ id })),
            onSome: (row: SmartCollectionRow) => Effect.succeed(row)
          }))
        )

      const resolveWith = (
        id: CollectionId,
        visiting: ReadonlyArray<CollectionId>
      ): Effect.Effect<
        ReadonlyArray<Candidate>,
        CollectionCycle | CollectionNotFound | Error
      > =>
        Effect.gen(function*() {
          yield* Effect.annotateCurrentSpan("collection.depth", visiting.length)
          if (visiting.includes(id)) {
            return yield* Effect.fail(new CollectionCycle({ path: [...visiting, id] }))
          }
          const trail = [...visiting, id]
          const collection = yield* load(id)

          const pool = collection.sourceId === null
            ? yield* source.all()
            : yield* resolveWith(collection.sourceId, trail)

          const filtered = collection.query.filters.reduce(applyLocalFilter, pool)

          const excluded = yield* Effect.forEach(
            excludedIds(collection.query),
            (excludedId) => resolveWith(excludedId, trail)
          )
          const excludedKeys = new Set(excluded.flat().map((candidate) => candidate.sha1))

          const remaining = filtered
            .filter((candidate) => !excludedKeys.has(candidate.sha1))
            .toSorted(byRatingThenSha1)

          return collection.query.operators.reduce<ReadonlyArray<Candidate>>(
            (selected, operator) => applyOperator(selected, operator, collection.seed),
            remaining
          )
        })

      return {
        resolve: (id: CollectionId) =>
          resolveWith(id, []).pipe(
            Effect.tap((resolved) =>
              Effect.annotateCurrentSpan("candidate.count", resolved.length)
            ),
            Effect.annotateSpans("collection.id", id),
            Effect.withSpan("collections/SmartCollectionEngine.resolve")
          )
      }
    })
  )
}
