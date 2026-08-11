import { Effect } from "effect"
import * as Client from "effect/unstable/sql/SqlClient"

/**
 * A rom row carried one hash doing two jobs: the blob's address in the CAS, and
 * the game's identity. They are the same value only while the stored bytes are
 * the canonical dump — the moment a blob is an encoding of that dump, a chd or a
 * zip, they diverge.
 *
 * `sha1` stays the CAS address. `canonical_sha1` is the identity the DAT
 * publishes, and it is unique: that constraint is what makes one game one entry.
 *
 * Every existing row is a raw dump stored as-is, so both hashes are equal.
 */
export default Effect.gen(function*() {
  const sql = yield* Client.SqlClient

  yield* sql`ALTER TABLE roms ADD COLUMN canonical_sha1 TEXT`
  yield* sql`ALTER TABLE roms ADD COLUMN encoding TEXT NOT NULL DEFAULT 'raw'`
  yield* sql`UPDATE roms SET canonical_sha1 = sha1 WHERE canonical_sha1 IS NULL`
  yield* sql`CREATE UNIQUE INDEX idx_roms_canonical_sha1 ON roms(canonical_sha1)`
})
