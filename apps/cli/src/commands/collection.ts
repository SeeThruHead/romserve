import { SmartCollection, SmartCollectionRepository } from "@romserve/collections"
import type { SmartCollectionRow } from "@romserve/collections"
import { AbsolutePath } from "@romserve/kernel"
import { Console, Effect, Layer, Option, Schema } from "effect"
import * as Argument from "effect/unstable/cli/Argument"
import * as Command from "effect/unstable/cli/Command"
import * as Flag from "effect/unstable/cli/Flag"
import { readFile } from "node:fs/promises"
import * as Database from "../platform/database.ts"
import * as Migrator from "../platform/migrator.ts"
import { collectionIdOf, defaultDb } from "./paths.ts"

/**
 * Crude on purpose. There is no UI yet, and a collection has to exist before a
 * query can be pointed at a folder and iterated on. It reads the same JSON the
 * database stores, so there is nothing to learn beyond the schema.
 */

const dbFlag = Flag.file("db").pipe(
  Flag.withDescription(`Catalog sqlite database file (default: ${defaultDb}).`),
  Flag.withDefault(defaultDb)
)

const repository = (db: string) =>
  SmartCollectionRepository.Default.pipe(
    Layer.provide(Migrator.layer),
    Layer.provideMerge(Database.layer({ filename: db }))
  )

const decode = Schema.decodeUnknownEffect(SmartCollection)

const describe = (row: SmartCollectionRow): string =>
  `${row.id}  ${row.name}  [${row.materialization}]  → ${row.path}`

const fileArgument = Argument.file("file", { mustExist: true }).pipe(
  Argument.withDescription("JSON file holding the collection.")
)

const idArgument = Argument.integer("id").pipe(
  Argument.withDescription("Collection id.")
)

const createCommand = Command.make(
  "create",
  { file: fileArgument, db: dbFlag },
  ({ db, file }) =>
    Effect.gen(function*() {
      const contents = yield* Effect.promise(() => readFile(file, "utf8"))
      const collection = yield* decode(JSON.parse(contents))
      const collections = yield* SmartCollectionRepository
      yield* collections.upsert(collection)
      yield* Console.log(`Saved ${describe(collection)}`)
    }).pipe(Effect.provide(repository(db)))
)

const listCommand = Command.make(
  "list",
  { db: dbFlag },
  ({ db }) =>
    Effect.gen(function*() {
      const collections = yield* SmartCollectionRepository
      const rows = yield* collections.list()
      yield* Console.log(
        rows.length === 0 ? "No collections." : rows.map(describe).join("\n")
      )
    }).pipe(Effect.provide(repository(db)))
)

const showCommand = Command.make(
  "show",
  { id: idArgument, db: dbFlag },
  ({ db, id }) =>
    Effect.gen(function*() {
      const collections = yield* SmartCollectionRepository
      const found = yield* collections.findById(yield* collectionIdOf(id))
      yield* Option.match(found, {
        onNone: () => Console.log(`No collection ${id}.`),
        onSome: (row) => Console.log(JSON.stringify(row, null, 2))
      })
    }).pipe(Effect.provide(repository(db)))
)

export const collectionCommand = Command.make("collection").pipe(
  Command.withSubcommands([createCommand, listCommand, showCommand])
)

export const collectionPath = (row: SmartCollectionRow): AbsolutePath => AbsolutePath.make(row.path)
