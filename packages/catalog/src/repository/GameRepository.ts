import { Context, Effect, Layer, type Option } from "effect"
import type * as Schema from "effect/Schema"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { GameId } from "../schema/primitives.ts"
import { Game } from "../schema/rows.ts"
import { span } from "../tracing.ts"

export class GameRepository extends Context.Service<GameRepository, {
  readonly upsert: (game: Game) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly findById: (
    id: GameId
  ) => Effect.Effect<Option.Option<Game>, Schema.SchemaError | SqlError>
  readonly deleteById: (id: GameId) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/GameRepository") {
  static Default: Layer.Layer<GameRepository, never, Client.SqlClient> = Layer.effect(
    GameRepository
  )(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const upsertSchema = SqlSchema.void({
        Request: Game,
        execute: (request) =>
          sql`
            INSERT INTO games ${sql.insert(request)}
            ON CONFLICT(id) DO UPDATE SET
              title = excluded.title,
              system = excluded.system,
              year = excluded.year,
              rating_igdb = excluded.rating_igdb,
              rating_moby = excluded.rating_moby,
              rating_user = excluded.rating_user
          `
      })

      const findByIdSchema = SqlSchema.findOneOption({
        Request: GameId,
        Result: Game,
        execute: (id) => sql`SELECT * FROM games WHERE id = ${id}`
      })

      const deleteByIdSchema = SqlSchema.void({
        Request: GameId,
        execute: (id) => sql`DELETE FROM games WHERE id = ${id}`
      })

      return {
        upsert: span("catalog/GameRepository.upsert", upsertSchema),
        findById: span("catalog/GameRepository.findById", findByIdSchema),
        deleteById: span("catalog/GameRepository.deleteById", deleteByIdSchema)
      }
    })
  )
}
