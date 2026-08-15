// DAT file parser — ClrMamePro text format (libretro-database, MAME)

import { ByteSize, Crc32, Md5, Sha1 } from "@romserve/kernel"
import type { DatFile, DatGame, DatHeader, DatRom } from "./parse.ts"
import { requireDatName } from "./parse.ts"

type Token =
  | { readonly type: "lparen" }
  | { readonly type: "rparen" }
  | { readonly type: "word"; readonly value: string }
  | { readonly type: "string"; readonly value: string }

const isWs = (c: string): boolean => c === " " || c === "\t" || c === "\n" || c === "\r"

const tokenize = (input: string): Array<Token> => {
  const tokens: Array<Token> = []
  const n = input.length
  let i = 0
  while (i < n) {
    const c = input[i]!
    if (isWs(c)) {
      i++
      continue
    }
    if (c === "(") {
      tokens.push({ type: "lparen" })
      i++
      continue
    }
    if (c === ")") {
      tokens.push({ type: "rparen" })
      i++
      continue
    }
    if (c === "\"") {
      let j = i + 1
      while (j < n && input[j] !== "\"") j++
      tokens.push({ type: "string", value: input.slice(i + 1, j) })
      i = j + 1
      continue
    }
    let j = i
    while (j < n) {
      const cj = input[j]!
      if (isWs(cj) || cj === "(" || cj === ")" || cj === "\"") break
      j++
    }
    tokens.push({ type: "word", value: input.slice(i, j) })
    i = j
  }
  return tokens
}

type Body = {
  readonly entries: ReadonlyArray<{ readonly key: string; readonly value: string | Body }>
}

const parseBody = (tokens: ReadonlyArray<Token>, start: number): { body: Body; end: number } => {
  const entries: Array<{ key: string; value: string | Body }> = []
  let i = start
  while (i < tokens.length) {
    const tok = tokens[i]!
    if (tok.type === "rparen") return { body: { entries }, end: i }
    if (tok.type !== "word") {
      throw new Error(`Expected key at token ${i}, got ${tok.type}`)
    }
    const key = tok.value
    i++
    const next = tokens[i]
    if (!next) throw new Error("Unexpected end of input")
    if (next.type === "lparen") {
      const sub = parseBody(tokens, i + 1)
      entries.push({ key, value: sub.body })
      i = sub.end + 1
    } else if (next.type === "string" || next.type === "word") {
      entries.push({ key, value: next.value })
      i++
    } else {
      throw new Error(`Unexpected token after key '${key}'`)
    }
  }
  throw new Error("Unclosed block")
}

const getString = (body: Body, key: string): string | undefined =>
  body.entries.find((entry) => entry.key === key && typeof entry.value === "string")
    ?.value as string | undefined

const getBlocks = (body: Body, key: string): Array<Body> =>
  body.entries
    .filter((entry) => entry.key === key && typeof entry.value !== "string")
    .map((entry) => entry.value as Body)

const hashOrNull = <A>(
  brand: { make: (value: string) => A },
  raw: string | undefined
): A | null => {
  const value = (raw ?? "").toLowerCase()
  return value === "" ? null : brand.make(value)
}

const parseRom = (body: Body): DatRom => ({
  name: getString(body, "name") ?? "",
  size: ByteSize.make(Number(getString(body, "size") ?? 0)),
  crc32: hashOrNull(Crc32, getString(body, "crc")),
  md5: hashOrNull(Md5, getString(body, "md5")),
  sha1: hashOrNull(Sha1, getString(body, "sha1"))
})

const parseGame = (body: Body): DatGame => {
  const name = getString(body, "name") ?? ""
  return {
    name,
    description: getString(body, "description") ?? name,
    roms: getBlocks(body, "rom").map(parseRom)
  }
}

export const parseCmpDat = (text: string): DatFile => {
  if (!text.trim()) throw new Error("Empty DAT input")
  const tokens = tokenize(text)
  let header: DatHeader | undefined
  const games: Array<DatGame> = []
  let i = 0
  while (i < tokens.length) {
    const nameTok = tokens[i]!
    if (nameTok.type !== "word") {
      throw new Error(`Expected top-level block name at token ${i}`)
    }
    i++
    const lp = tokens[i]
    if (!lp || lp.type !== "lparen") {
      throw new Error(`Expected '(' after '${nameTok.value}'`)
    }
    const { body, end } = parseBody(tokens, i + 1)
    i = end + 1
    if (nameTok.value === "clrmamepro") {
      header = {
        name: requireDatName(getString(body, "name") ?? ""),
        description: getString(body, "description") ?? "",
        version: getString(body, "version") ?? ""
      }
    } else if (nameTok.value === "game") {
      games.push(parseGame(body))
    }
  }
  if (!header) throw new Error("Missing 'clrmamepro' header block")
  return { header, games }
}
