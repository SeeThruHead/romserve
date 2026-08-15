import { Context, Data } from "effect"
import type { Effect } from "effect"

export class DatSourceError extends Data.TaggedError("DatSourceError")<{
  readonly detail: string
}> {}

/**
 * Where published DAT files come from.
 *
 * The catalog knows it needs their text; it does not know they are files in a
 * directory. That is the shell's answer, and keeping it there is what lets the
 * catalog run somewhere with no filesystem at all — fetched over HTTP, embedded
 * in the binary, served from a bucket.
 *
 * Whole files, not a stream: a DAT is parsed in one pass and the largest we ship
 * is a few megabytes.
 */
export class DatSource extends Context.Service<DatSource, {
  /** Every DAT available, as text, in no particular order. */
  readonly all: Effect.Effect<ReadonlyArray<string>, DatSourceError>
}>()("catalog/DatSource") {}
