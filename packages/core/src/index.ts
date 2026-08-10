import type { DomainEvent } from "@romserve/events"

export type ContentAdded = DomainEvent & {
  readonly type: "ContentAdded"
  readonly hash: string
}

export {
  CasIoError,
  CasVerifyError,
  type CasWriteInput,
  type CasWriteItem,
  CasWriter,
  type CasWriteResult,
  Sha1
} from "./cas/CasWriter.ts"
export { DatIndex, type DatMatch } from "./dat/index.ts"
export { parseCmpDat } from "./dat/parse-cmp.ts"
export {
  type DatFile,
  DatFileSchema,
  type DatGame,
  DatGameSchema,
  type DatHeader,
  DatHeaderSchema,
  DatParseError,
  DatParser,
  DatParserLive,
  type DatRom,
  DatRomSchema,
  parseAnyDat,
  parseDat
} from "./dat/parse.ts"
export { type FileHashes, Hasher, HasherError, HasherLive } from "./hasher/hasher.ts"
