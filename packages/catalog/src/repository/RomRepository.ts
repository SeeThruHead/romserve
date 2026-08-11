import { Context, Effect, Layer, Option } from "effect"
import type * as Schema from "effect/Schema"
import * as Client from "effect/unstable/sql/SqlClient"
import type { SqlError } from "effect/unstable/sql/SqlError"
import * as SqlSchema from "effect/unstable/sql/SqlSchema"
import { Sha1 } from "../schema/primitives.ts"
import type { Rom } from "../schema/rows.ts"
import { romFromRow, RomRow, rowFromRom } from "../schema/rows.ts"
import { span } from "../tracing.ts"

export class RomRepository extends Context.Service<RomRepository, {
  readonly upsert: (rom: Rom) => Effect.Effect<void, Schema.SchemaError | SqlError>
  readonly findBySha1: (
    sha1: Sha1
  ) => Effect.Effect<Option.Option<Rom>, Schema.SchemaError | SqlError>
  readonly deleteBySha1: (sha1: Sha1) => Effect.Effect<void, Schema.SchemaError | SqlError>
}>()("catalog/RomRepository") {
  static Default: Layer.Layer<RomRepository, never, Client.SqlClient> = Layer.effect(RomRepository)(
    Effect.gen(function*() {
      const sql = yield* Client.SqlClient

      const upsertSchema = SqlSchema.void({
        Request: RomRow,
        execute: (request) =>
          sql`
            INSERT INTO roms ${sql.insert(request)}
            ON CONFLICT(sha1) DO UPDATE SET
              game_id = excluded.game_id,
              system = excluded.system,
              source_path = excluded.source_path,
              display_name_override = excluded.display_name_override,
              part = excluded.part,
              size_bytes = excluded.size_bytes,
              format = excluded.format
          `
      })

      const findBySha1Schema = SqlSchema.findOneOption({
        Request: Sha1,
        Result: RomRow,
        execute: (sha1) => sql`SELECT * FROM roms WHERE sha1 = ${sha1}`
      })

      const deleteBySha1Schema = SqlSchema.void({
        Request: Sha1,
        execute: (sha1) => sql`DELETE FROM roms WHERE sha1 = ${sha1}`
      })

      return {
        upsert: (rom) => span("catalog/RomRepository.upsert", upsertSchema)(rowFromRom(rom)),
        findBySha1: (sha1) =>
          span("catalog/RomRepository.findBySha1", findBySha1Schema)(sha1).pipe(
            Effect.map(Option.map(romFromRow))
          ),
        deleteBySha1: span("catalog/RomRepository.deleteBySha1", deleteBySha1Schema)
      }
    })
  )
}
