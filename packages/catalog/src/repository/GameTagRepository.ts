import { Context, Effect, Layer, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { GameId } from "../schema/primitives.ts"
import { GameTag } from "../schema/rows.ts"
import { span } from "../tracing.ts"

export class GameTagRepository extends Context.Service<GameTagRepository, {
  readonly insertMany: (
    tags: ReadonlyArray<GameTag>
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly findByGameId: (
    gameId: GameId
  ) => Effect.Effect<ReadonlyArray<GameTag>, Schema.SchemaError | SqlError>
  readonly deleteByGameId: (
    gameId: GameId
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/GameTagRepository") {
  static Default: Layer.Layer<GameTagRepository, never, Client.SqlClient> = Layer.effect(
    GameTagRepository
  )(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const insertManySchema = SqlSchema.void({
        Request: Schema.Array(GameTag),
        execute: (request) =>
          sql`INSERT INTO game_tags ${sql.insert(request)} ON CONFLICT DO NOTHING`
      })

      const findByGameIdSchema = SqlSchema.findAll({
        Request: GameId,
        Result: GameTag,
        execute: (gameId) => sql`SELECT * FROM game_tags WHERE game_id = ${gameId}`
      })

      const deleteByGameIdSchema = SqlSchema.void({
        Request: GameId,
        execute: (gameId) => sql`DELETE FROM game_tags WHERE game_id = ${gameId}`
      })

      return {
        insertMany: span(
          "catalog/GameTagRepository.insertMany",
          (tags) => tags.length === 0 ? Effect.void : insertManySchema(tags)
        ),
        findByGameId: span("catalog/GameTagRepository.findByGameId", findByGameIdSchema),
        deleteByGameId: span("catalog/GameTagRepository.deleteByGameId", deleteByGameIdSchema)
      }
    })
  )
}
