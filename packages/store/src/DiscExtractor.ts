import { Context, Data } from "effect"
import type { Effect } from "effect"
import type { AbsolutePath } from "./values.ts"

export class DiscExtractError extends Data.TaggedError("DiscExtractError")<{
  readonly path: AbsolutePath
  readonly detail: string
}> {}

/**
 * Turns a compressed disc image back into the track data a DAT publishes.
 *
 * The store knows that some files hold a disc and that identifying one means
 * getting at its tracks. It does not know that this is `chdman extractcd
 * --splitbin`, because that is a binary on somebody's PATH — a platform fact,
 * and the shell's to supply. A store that shelled out itself could not run
 * anywhere that binary is absent, which includes every runtime that is not this
 * one.
 *
 * Tracks come back in order. Track 1 is the data track and is what identifies
 * the release.
 */
export class DiscExtractor extends Context.Service<DiscExtractor, {
  readonly tracksOf: (
    path: AbsolutePath
  ) => Effect.Effect<ReadonlyArray<Uint8Array>, DiscExtractError>
}>()("store/DiscExtractor") {}
