import { type DomainEvent } from "@romserve/events"

export type ContentAdded = DomainEvent & {
  readonly type: "ContentAdded"
  readonly hash: string
}

export {
  CasIoError,
  CasVerifyError,
  CasWriter,
  Sha1,
  type CasWriteInput,
  type CasWriteItem,
  type CasWriteResult,
} from "./cas/CasWriter.ts"
export { Hasher, HasherError, HasherLive, type FileHashes } from "./hasher/hasher.ts"
export {
  DatFileSchema,
  DatGameSchema,
  DatHeaderSchema,
  DatParseError,
  DatParser,
  DatParserLive,
  DatRomSchema,
  parseAnyDat,
  parseDat,
  type DatFile,
  type DatGame,
  type DatHeader,
  type DatRom,
} from "./dat/parse.ts"
export { parseCmpDat } from "./dat/parse-cmp.ts"
export { DatIndex, type DatMatch } from "./dat/index.ts"
