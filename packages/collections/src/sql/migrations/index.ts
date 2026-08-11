import smartCollections from "./001_smart_collections.ts"
import collectionRefs from "./002_collection_refs.ts"

/** Ids are global across modules — see the catalog's migrations index. */
export const migrations = {
  "2001_smart_collections": smartCollections,
  "3002_collection_refs": collectionRefs
} as const
