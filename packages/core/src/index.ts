import { EpochMillis } from "@romserve/events"
import { Sha1 } from "@romserve/kernel"
import { Schema } from "effect"

export const ContentAdded = Schema.Struct({
  type: Schema.tag("ContentAdded"),
  timestamp: EpochMillis,
  hash: Sha1
})
export type ContentAdded = typeof ContentAdded.Type

export {
  CasIoError,
  CasVerifyError,
  type CasWriteInput,
  type CasWriteItem,
  CasWriter,
  type CasWriteResult
} from "./cas/CasWriter.ts"
export { ContainerError, ContainerReader } from "./container/ContainerReader.ts"
export { type ContainerReading, readContainer } from "./container/index.ts"
export { DatIndex, type DatMatch } from "./dat/index.ts"
export { parseCmpDat } from "./dat/parse-cmp.ts"
export {
  type DatFile,
  DatFileSchema,
  type DatGame,
  DatGameSchema,
  type DatHeader,
  DatHeaderSchema,
  DatName,
  DatParseError,
  DatParser,
  DatParserLive,
  type DatRom,
  DatRomSchema,
  parseAnyDat,
  parseDat
} from "./dat/parse.ts"
export { systemForDat } from "./dat/systems.ts"
export { type FileHashes, Hasher, HasherError, HasherLive } from "./hasher/hasher.ts"
