import { Effect } from "effect"

export const span = <Args extends ReadonlyArray<unknown>, A, E, R>(
  name: string,
  f: (...args: Args) => Effect.Effect<A, E, R>
): (...args: Args) => Effect.Effect<A, E, R> =>
(...args: Args) => f(...args).pipe(Effect.withSpan(name))
