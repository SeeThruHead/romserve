// DAT file parser — Logiqx XML format (No-Intro, Redump)

import { ByteSize, Crc32, Md5, Sha1 } from "@romserve/kernel"
import { Context, Data, Effect, Layer, Schema } from "effect"
import { XMLParser } from "fast-xml-parser"
import { parseCmpDat } from "./parse-cmp.ts"

// ---------------------------------------------------------------------------
// Schemas — the canonical shape of a parsed DAT file
// ---------------------------------------------------------------------------

/**
 * The name of a published DAT — "Nintendo - Super Nintendo Entertainment
 * System". It identifies an artefact and is compared for equality, so it is
 * branded.
 *
 * A game's title is not: two games may share one, nothing is looked up by it,
 * and it exists to be shown to a person. That is the line — identity is
 * branded, prose is a string.
 */
export const DatName = Schema.String
  .check(Schema.isMinLength(1))
  .pipe(Schema.brand("DatName"))
export type DatName = typeof DatName.Type

/**
 * A DAT with no name cannot be used: the system a rom belongs to is read off it.
 * Rejecting here beats carrying an empty string to whoever looks it up.
 */
export const requireDatName = (raw: string): DatName => {
  if (raw === "") throw new Error("Not a valid DAT file: <header> has no <name>")
  return DatName.make(raw)
}

export const DatRomSchema = Schema.Struct({
  name: Schema.String,
  size: ByteSize,
  crc32: Schema.NullOr(Crc32),
  md5: Schema.NullOr(Md5),
  sha1: Schema.NullOr(Sha1)
})
export type DatRom = typeof DatRomSchema.Type

export const DatGameSchema = Schema.Struct({
  name: Schema.String,
  description: Schema.String,
  roms: Schema.Array(DatRomSchema)
})
export type DatGame = typeof DatGameSchema.Type

export const DatHeaderSchema = Schema.Struct({
  name: DatName,
  description: Schema.String,
  version: Schema.String
})
export type DatHeader = typeof DatHeaderSchema.Type

export const DatFileSchema = Schema.Struct({
  header: DatHeaderSchema,
  games: Schema.Array(DatGameSchema)
})
export type DatFile = typeof DatFileSchema.Type

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class DatParseError extends Data.TaggedError("DatParseError")<{
  readonly reason: string
  readonly cause?: unknown
}> {}

// ---------------------------------------------------------------------------
// Raw XML parsing
// ---------------------------------------------------------------------------

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  allowBooleanAttributes: true,
  parseAttributeValue: false, // keep hashes as strings, not numbers
  trimValues: false
})

const toArray = <T>(value: T | Array<T> | undefined): Array<T> =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

const hashOrNull = <A>(
  brand: { make: (value: string) => A },
  raw: string | undefined
): A | null => {
  const value = (raw ?? "").toLowerCase()
  return value === "" ? null : brand.make(value)
}

const parseRom = (raw: Record<string, string>): DatRom => ({
  name: raw["@_name"] ?? "",
  size: ByteSize.make(Number(raw["@_size"])),
  crc32: hashOrNull(Crc32, raw["@_crc"]),
  md5: hashOrNull(Md5, raw["@_md5"]),
  sha1: hashOrNull(Sha1, raw["@_sha1"])
})

const parseGame = (raw: Record<string, unknown>): DatGame => ({
  name: (raw["@_name"] as string) ?? "",
  description: (raw["description"] as string) ?? "",
  roms: toArray(raw["rom"] as Record<string, string> | Array<Record<string, string>>).map(parseRom)
})

export const parseDat = (xml: string): DatFile => {
  if (!xml.trim()) {
    throw new Error("Empty DAT input")
  }

  const doc = parser.parse(xml)
  const datafile = doc["datafile"]

  if (!datafile) {
    throw new Error("Not a valid DAT file: missing <datafile> root element")
  }

  const header = datafile["header"]
  if (!header) {
    throw new Error("Not a valid DAT file: missing <header> element")
  }

  return {
    header: {
      name: requireDatName(String(header["name"] ?? "")),
      description: String(header["description"] ?? ""),
      version: String(header["version"] ?? "")
    },
    games: toArray(datafile["game"]).map(parseGame)
  }
}

// ---------------------------------------------------------------------------
// DatParser Service — swappable via DI
// ---------------------------------------------------------------------------

export class DatParser extends Context.Service<DatParser, {
  readonly parse: (xml: string) => Effect.Effect<DatFile, DatParseError>
}>()("DatParser") {}

const isXmlDat = (text: string): boolean => {
  const trimmed = text.trimStart()
  return trimmed.startsWith("<?xml") || trimmed.startsWith("<datafile")
}

export const parseAnyDat = (text: string): DatFile =>
  isXmlDat(text) ? parseDat(text) : parseCmpDat(text)

export const DatParserLive: Layer.Layer<DatParser> = Layer.succeed(DatParser, {
  parse: (text) =>
    Effect.try({
      try: () => parseAnyDat(text),
      catch: (cause) =>
        new DatParseError({
          reason: cause instanceof Error ? cause.message : "Unknown parse error",
          cause
        })
    })
})
