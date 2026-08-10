import { Context, Effect, Layer, Schema } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { Sha1 } from "../schema/primitives.ts"
import { RomTag } from "../schema/rows.ts"
import { span } from "../tracing.ts"

export class RomTagRepository extends Context.Service<RomTagRepository, {
  readonly insertMany: (
    tags: ReadonlyArray<RomTag>
  ) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly findBySha1: (
    sha1: Sha1
  ) => Effect.Effect<ReadonlyArray<RomTag>, Schema.SchemaError | SqlError>
  readonly deleteBySha1: (sha1: Sha1) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/RomTagRepository") {
  static Default: Layer.Layer<RomTagRepository, never, Client.SqlClient> = Layer.effect(
    RomTagRepository
  )(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const insertManySchema = SqlSchema.void({
        Request: Schema.Array(RomTag),
        execute: (request) =>
          sql`INSERT INTO rom_tags ${sql.insert(request)} ON CONFLICT DO NOTHING`
      })

      const findBySha1Schema = SqlSchema.findAll({
        Request: Sha1,
        Result: RomTag,
        execute: (sha1) => sql`SELECT * FROM rom_tags WHERE sha1 = ${sha1}`
      })

      const deleteBySha1Schema = SqlSchema.void({
        Request: Sha1,
        execute: (sha1) => sql`DELETE FROM rom_tags WHERE sha1 = ${sha1}`
      })

      return {
        insertMany: span(
          "catalog/RomTagRepository.insertMany",
          (tags) => tags.length === 0 ? Effect.void : insertManySchema(tags)
        ),
        findBySha1: span("catalog/RomTagRepository.findBySha1", findBySha1Schema),
        deleteBySha1: span("catalog/RomTagRepository.deleteBySha1", deleteBySha1Schema)
      }
    })
  )
}
