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
  /**
   * Says whether the rom was stored. A caller that also writes rows referencing
   * it — tags, review — has to know, or it writes a foreign key to nothing.
   */
  readonly upsert: (
    rom: Rom
  ) => Effect.Effect<"stored" | "already-held", Schema.SchemaError | SqlError>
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
              canonical_sha1 = excluded.canonical_sha1,
              encoding = excluded.encoding,
              game_id = excluded.game_id,
              system = excluded.system,
              source_path = excluded.source_path,
              display_name_override = excluded.display_name_override,
              part = excluded.part,
              size_bytes = excluded.size_bytes,
              format = excluded.format
          `
      })

      const heldSha1ForSchema = SqlSchema.findOneOption({
        Request: Sha1,
        Result: RomRow,
        execute: (canonicalSha1) => sql`SELECT * FROM roms WHERE canonical_sha1 = ${canonicalSha1}`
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
        /**
         * One game, one entry. A second encoding of a game already held is a
         * no-op — the blob that arrived first stays.
         *
         * The check is a read rather than a second ON CONFLICT clause: SQLite
         * will not take two conflict targets on this statement, and the read
         * says plainly what the rule is.
         */
        upsert: (rom) =>
          Effect.gen(function*() {
            const row = rowFromRom(rom)
            const held = yield* heldSha1ForSchema(row.canonicalSha1)
            const heldElsewhere = Option.isSome(held) && held.value.sha1 !== row.sha1
            if (heldElsewhere) return "already-held" as const
            yield* span("catalog/RomRepository.upsert", upsertSchema)(row)
            return "stored" as const
          }),
        findBySha1: (sha1) =>
          span("catalog/RomRepository.findBySha1", findBySha1Schema)(sha1).pipe(
            Effect.map(Option.map(romFromRow))
          ),
        deleteBySha1: span("catalog/RomRepository.deleteBySha1", deleteBySha1Schema)
      }
    })
  )
}
