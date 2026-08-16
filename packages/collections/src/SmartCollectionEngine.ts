import { Context, Data, Effect, Layer, Option, Schema } from "effect"
import type * as Client from "effect/unstable/sql/SqlClient"
import { Library } from "./Library.ts"
import { SmartCollectionRepository } from "./repository/SmartCollectionRepository.ts"
import type { SmartCollectionRow } from "./schema/collection.ts"
import type { LibraryEntry } from "./schema/library-entry.ts"
import { CollectionId } from "./schema/primitives.ts"
import type { Filter, Operator, QueryNode, RatingSource } from "./schema/query.ts"
import { ByteSize } from "./values.ts"

export class CollectionCycle extends Data.TaggedError("CollectionCycle")<{
  readonly path: ReadonlyArray<CollectionId>
}> {
  override get message(): string {
    return `collection cycle: ${this.path.join(" -> ")}`
  }
}

export class CollectionNotFound
  extends Schema.TaggedError<CollectionNotFound>()("CollectionNotFound", {
    id: CollectionId
  })
{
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

/**
 * What a collection resolved to, and what it cost. A size budget that quietly
 * truncated would read as "everything fit"; the dropped list is how the caller
 * can say otherwise.
 */
export type Resolution = {
  readonly entries: ReadonlyArray<LibraryEntry>
  readonly dropped: ReadonlyArray<DroppedEntry>
}

export type DroppedEntry = {
  readonly entry: LibraryEntry
  readonly reason: "over-budget"
}

export type FitOutcome =
  | {
    readonly _tag: "Fitted"
    readonly taken: ReadonlyArray<LibraryEntry>
    readonly dropped: ReadonlyArray<DroppedEntry>
  }
  | {
    readonly _tag: "Overflow"
    readonly mandatoryBytes: ByteSize
    readonly budget: ByteSize
  }

/**
 * Pack a collection into a byte budget.
 *
 * Favourites and whatever is being played go in first and are never traded
 * away — those are promises to the user, not candidates. If they alone do not
 * fit there is no honest answer, so it overflows rather than quietly breaking
 * one of them.
 *
 * The rest is greedy in the order the query already put them, which is the
 * order the user asked for. An optimal packer would fit marginally more and
 * choose in ways nobody can explain.
 */
export const applyFit = (
  entries: ReadonlyArray<LibraryEntry>,
  budget: ByteSize
): FitOutcome => {
  const mandatory = entries.filter(isPinned)
  const mandatoryBytes = mandatory.reduce((sum, entry) => sum + entry.sizeBytes, 0)
  if (mandatoryBytes > budget) {
    return { _tag: "Overflow", mandatoryBytes: ByteSize.make(mandatoryBytes), budget }
  }

  // A running total, so the fold does not rebuild two arrays per entry — a
  // collection can be 200k long.
  const taken: Array<LibraryEntry> = []
  const dropped: Array<DroppedEntry> = []
  entries.filter((entry) => !isPinned(entry)).reduce((used, entry) => {
    if (used + entry.sizeBytes > budget) {
      dropped.push({ entry, reason: "over-budget" })
      return used
    }
    taken.push(entry)
    return used + entry.sizeBytes
  }, mandatoryBytes)

  // Kept in the query's order rather than mandatory-first, so the result reads
  // the way the user asked for it.
  const keep = new Set(taken.map((entry) => entry.sha1))
  return {
    _tag: "Fitted",
    taken: entries.filter((entry) => isPinned(entry) || keep.has(entry.sha1)),
    dropped
  }
}

const applyOperator = (
  resolution: Resolution,
  operator: Operator,
  seed: number
): Resolution => {
  const entries = resolution.entries
  switch (operator._tag) {
    case "TopN":
      return { ...resolution, entries: takeTopN(entries, operator.n, operator.perSystem) }
    case "Fit": {
      const outcome = applyFit(entries, operator.bytes)
      // An overflow leaves the collection untouched: the caller is told what it
      // would have cost rather than handed a set with a promise broken in it.
      return outcome._tag === "Fitted"
        ? { entries: outcome.taken, dropped: [...resolution.dropped, ...outcome.dropped] }
        : resolution
    }
    case "Shuffle": {
      if (!operator.keepPinned) return { ...resolution, entries: shuffled(entries, seed) }
      const pinned = entries.filter(isPinned)
      const rest = entries.filter((c) => !isPinned(c))
      return { ...resolution, entries: [...pinned, ...shuffled(rest, seed)] }
    }
  }
}

const excludedIds = (query: QueryNode): ReadonlyArray<CollectionId> =>
  query.filters.flatMap((f) => f._tag === "NotIn" ? [f.collectionId] : [])

export class SmartCollectionEngine extends Context.Service<SmartCollectionEngine, {
  readonly resolve: (
    id: CollectionId
  ) => Effect.Effect<Resolution, CollectionCycle | CollectionNotFound | Error>
}>()("collections/SmartCollectionEngine") {
  /**
   * Wired from a database and a Library, which is the one thing collections
   * cannot supply itself: which games exist is another module's business, so it
   * is asked for rather than reached for.
   */
  static layer: Layer.Layer<SmartCollectionEngine, never, Client.SqlClient | Library> = Layer
    .effect(SmartCollectionEngine)(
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
        ): Effect.Effect<Resolution, CollectionCycle | CollectionNotFound | Error> =>
          Effect.gen(function*() {
            yield* Effect.annotateCurrentSpan("collection.depth", visiting.length)
            if (visiting.includes(id)) {
              return yield* Effect.fail(new CollectionCycle({ path: [...visiting, id] }))
            }
            const trail = [...visiting, id]
            const collection = yield* load(id)

            const pool = collection.sourceId === null
              ? yield* library.entries()
              : (yield* resolveWith(collection.sourceId, trail)).entries

            const filtered = collection.query.filters.reduce(applyLocalFilter, pool)

            const excluded = yield* Effect.forEach(
              excludedIds(collection.query),
              (excludedId) => resolveWith(excludedId, trail)
            )
            const excludedKeys = new Set(
              excluded.flatMap((resolution) => resolution.entries).map((entry) => entry.sha1)
            )

            const remaining = filtered
              .filter((entry) => !excludedKeys.has(entry.sha1))
              .toSorted(byRatingThenSha1)

            return collection.query.operators.reduce<Resolution>(
              (resolution, operator) => applyOperator(resolution, operator, collection.seed),
              { entries: remaining, dropped: [] }
            )
          })

        return {
          resolve: (id: CollectionId) =>
            resolveWith(id, []).pipe(
              Effect.tap((resolved) =>
                Effect.annotateCurrentSpan({
                  "entry.count": resolved.entries.length,
                  "entry.dropped": resolved.dropped.length
                })
              ),
              Effect.annotateSpans("collection.id", id),
              Effect.withSpan("collections/SmartCollectionEngine.resolve")
            )
        }
      })
    ).pipe(Layer.provide(SmartCollectionRepository.Default))
}
