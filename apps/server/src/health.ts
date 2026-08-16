import { Context, Effect, Layer, Ref } from "effect"

export type HealthState = "starting" | "ready" | "degraded" | "stopping"
export const healthResponse = (state: HealthState): Response =>
  new Response(JSON.stringify({ status: state }), {
    status: state === "ready" ? 200 : state === "degraded" ? 503 : 425,
    headers: { "content-type": "application/json" }
  })
export class Health extends Context.Service<Health, {
  readonly get: Effect.Effect<HealthState>
  readonly set: (state: HealthState) => Effect.Effect<void>
}>()("romserve/server/Health") {
  static readonly layer = Layer.effect(Health)(Effect.gen(function*() {
    const state = yield* Ref.make<HealthState>("starting")
    return Health.of({ get: Ref.get(state), set: (next) => Ref.set(state, next) })
  }))
}
