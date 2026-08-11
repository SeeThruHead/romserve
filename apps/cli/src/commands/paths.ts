import { CollectionId } from "@romserve/collections"
import { Effect } from "effect"
import { homedir } from "node:os"
import { join } from "node:path"

export const defaultStoreRoot = join(homedir(), ".romserve", "store")
export const defaultDb = join(homedir(), ".romserve", "catalog.db")
export const defaultStagingRoot = join(homedir(), ".romserve", "staging")

/**
 * argv yields an integer; a CollectionId is a *positive* one. Casting skipped
 * that check and let `project 0` reach a query.
 */
export const collectionIdOf = (raw: number): Effect.Effect<CollectionId, Error> =>
  Effect.try({
    try: () => CollectionId.make(raw),
    catch: () => new Error(`${raw} is not a collection id: ids are positive integers`)
  })
