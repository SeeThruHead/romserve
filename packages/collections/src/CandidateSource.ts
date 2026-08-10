import { Context, Effect, Layer } from "effect"
import type { Candidate } from "./schema/candidate.ts"

export class CandidateSource extends Context.Service<CandidateSource, {
  readonly all: () => Effect.Effect<ReadonlyArray<Candidate>>
}>()("collections/CandidateSource") {
  static fromArray = (candidates: ReadonlyArray<Candidate>): Layer.Layer<CandidateSource> =>
    Layer.succeed(CandidateSource)({ all: () => Effect.succeed(candidates) })
}
