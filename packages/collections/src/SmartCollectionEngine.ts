import { Context, Data, Effect, Layer, Option } from "effect"
import { Library } from "./Library.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { SmartCollectionRow } from "./schema/collection.ts"
import type { LibraryEntry } from "./schema/library-entry.ts"
import type { CollectionId } from "./schema/primitives.ts"
import type { Filter, Operator, QueryNode, RatingSource } from "./schema/query.ts"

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

const ratingOf = (entry: LibraryEntry, source: RatingSource): number | null => entry.ratings[source]

// igdb first, then moby, then the user's own — an unrated game sorts last.
const bestRating = (entry: LibraryEntry): number =>
  entry.ratings.igdb ?? entry.ratings.moby ?? entry.ratings.user ?? 0

const byRatingThenSha1 = (a: LibraryEntry, b: LibraryEntry): number => {
  const ra = bestRating(a)
  const rb = bestRating(b)
  if (ra !== rb) return rb - ra
  return a.sha1 < b.sha1 ? -1 : a.sha1 > b.sha1 ? 1 : 0
}

const isPinned = (entry: LibraryEntry): boolean => entry.favorited || entry.status === "playing"

const applyLocalFilter = (
  entries: ReadonlyArray<LibraryEntry>,
  filter: Filter
): ReadonlyArray<LibraryEntry> => {
  switch (filter._tag) {
    case "System":
      return entries.filter((c) => filter.systems.includes(c.system))
    case "Tag":
      return entries.filter((c) =>
        filter.mode === "all"
          ? filter.tags.every((t) => c.tags.includes(t))
          : filter.tags.some((t) => c.tags.includes(t))
      )
    case "Rating":
      return entries.filter((c) => {
        const value = ratingOf(c, filter.source)
        if (value === null) return false
        if (filter.min !== null && value < filter.min) return false
        if (filter.max !== null && value > filter.max) return false
        return true
      })
    case "LibraryStatus":
      return entries.filter((c) => c.status !== null && filter.statuses.includes(c.status))
    case "Favorited":
      return entries.filter((c) => c.favorited === filter.value)
    case "NotIn":
      return entries
  }
}

const takeTopN = (
  entries: ReadonlyArray<LibraryEntry>,
  n: number,
  perSystem: boolean
): ReadonlyArray<LibraryEntry> => {
  if (!perSystem) return entries.slice(0, n)
  const counts = new Map<string, number>()
  return entries.filter((c) => {
    const seen = counts.get(c.system) ?? 0
    if (seen >= n) return false
    counts.set(c.system, seen + 1)
    return true
  })
}

const fitToBudget = (
  entries: ReadonlyArray<LibraryEntry>,
  bytes: number
): ReadonlyArray<LibraryEntry> =>
  entries.reduce<{ readonly taken: ReadonlyArray<LibraryEntry>; readonly used: number }>(
    (state, entry) =>
      state.used + entry.sizeBytes > bytes
        ? state
        : { taken: [...state.taken, entry], used: state.used + entry.sizeBytes },
    { taken: [], used: 0 }
  ).taken

const applyOperator = (
  entries: ReadonlyArray<LibraryEntry>,
  operator: Operator,
  seed: number
): ReadonlyArray<LibraryEntry> => {
  switch (operator._tag) {
    case "TopN":
      return takeTopN(entries, operator.n, operator.perSystem)
    case "Fit":
      return fitToBudget(entries, operator.bytes)
    case "Shuffle": {
      if (!operator.keepPinned) return shuffled(entries, seed)
      const pinned = entries.filter(isPinned)
      const rest = entries.filter((c) => !isPinned(c))
      return [...pinned, ...shuffled(rest, seed)]
    }
  }
}

const excludedIds = (query: QueryNode): ReadonlyArray<CollectionId> =>
  query.filters.flatMap((f) => f._tag === "NotIn" ? [f.collectionId] : [])

export class SmartCollectionEngine extends Context.Service<SmartCollectionEngine, {
  readonly resolve: (
    id: CollectionId
  ) => Effect.Effect<ReadonlyArray<LibraryEntry>, CollectionCycle | CollectionNotFound | Error>
}>()("collections/SmartCollectionEngine") {
  static Default: Layer.Layer<
    SmartCollectionEngine,
    never,
    SmartCollectionRepository | Library
  > = Layer.effect(SmartCollectionEngine)(
    Effect.gen(function*() {
      const repository = yield* SmartCollectionRepository
      const library = yield* Library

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
        ReadonlyArray<LibraryEntry>,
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
            ? yield* library.entries()
            : yield* resolveWith(collection.sourceId, trail)

          const filtered = collection.query.filters.reduce(applyLocalFilter, pool)

          const excluded = yield* Effect.forEach(
            excludedIds(collection.query),
            (excludedId) => resolveWith(excludedId, trail)
          )
          const excludedKeys = new Set(excluded.flat().map((entry) => entry.sha1))

          const remaining = filtered
            .filter((entry) => !excludedKeys.has(entry.sha1))
            .toSorted(byRatingThenSha1)

          return collection.query.operators.reduce<ReadonlyArray<LibraryEntry>>(
            (selected, operator) => applyOperator(selected, operator, collection.seed),
            remaining
          )
        })

      return {
        resolve: (id: CollectionId) =>
          resolveWith(id, []).pipe(
            Effect.tap((resolved) => Effect.annotateCurrentSpan("entry.count", resolved.length)),
            Effect.annotateSpans("collection.id", id),
            Effect.withSpan("collections/SmartCollectionEngine.resolve")
          )
      }
    })
  )
}
