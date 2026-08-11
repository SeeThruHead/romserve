import { homedir } from "node:os"
import { join } from "node:path"

export const defaultStoreRoot = join(homedir(), ".romserve", "store")
export const defaultDb = join(homedir(), ".romserve", "catalog.db")
export const defaultStagingRoot = join(homedir(), ".romserve", "staging")
