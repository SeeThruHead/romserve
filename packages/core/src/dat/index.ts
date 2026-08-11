// DatIndex — O(1) hash-to-game lookup across one or more DAT files

import type { Crc32, Md5, Sha1 } from "@romserve/kernel"
import type { FileHashes } from "../hasher/hasher.ts"
import type { DatFile, DatGame, DatName, DatRom } from "./parse.ts"

export type DatMatch = {
  readonly game: DatGame
  readonly rom: DatRom
  readonly datName: DatName
}

export class DatIndex {
  readonly #bySha1: Map<string, Array<DatMatch>>
  readonly #byCrc32: Map<string, Array<DatMatch>>
  readonly #byMd5: Map<string, Array<DatMatch>>
  readonly #systems: Array<DatName>
  readonly #size: number

  private constructor(
    bySha1: Map<string, Array<DatMatch>>,
    byCrc32: Map<string, Array<DatMatch>>,
    byMd5: Map<string, Array<DatMatch>>,
    systems: Array<DatName>,
    size: number
  ) {
    this.#bySha1 = bySha1
    this.#byCrc32 = byCrc32
    this.#byMd5 = byMd5
    this.#systems = systems
    this.#size = size
  }

  static from(dat: DatFile): DatIndex {
    return DatIndex.fromMany([dat])
  }

  static fromMany(dats: ReadonlyArray<DatFile>): DatIndex {
    const matches = dats.flatMap((dat) =>
      dat.games.flatMap((game) =>
        game.roms.map((rom): DatMatch => ({ game, rom, datName: dat.header.name }))
      )
    )

    const indexBy = (
      key: (match: DatMatch) => string | null
    ): Map<string, Array<DatMatch>> =>
      matches
        .filter((match) => key(match) !== null)
        .reduce((index, match) => {
          const k = key(match)!.toLowerCase()
          const existing = index.get(k)
          if (existing === undefined) index.set(k, [match])
          else existing.push(match)
          return index
        }, new Map<string, Array<DatMatch>>())

    return new DatIndex(
      indexBy((match) => match.rom.sha1),
      indexBy((match) => match.rom.crc32),
      indexBy((match) => match.rom.md5),
      dats.map((dat) => dat.header.name),
      dats.reduce((total, dat) => total + dat.games.length, 0)
    )
  }

  get size(): number {
    return this.#size
  }

  get systems(): ReadonlyArray<DatName> {
    return this.#systems
  }

  lookupBySha1(sha1: Sha1): DatMatch | undefined {
    return this.#bySha1.get(sha1)?.[0]
  }

  lookupByCrc32(crc32: Crc32): DatMatch | undefined {
    return this.#byCrc32.get(crc32)?.[0]
  }

  lookupByMd5(md5: Md5): DatMatch | undefined {
    return this.#byMd5.get(md5)?.[0]
  }

  /**
   * Identify a file by whatever the DAT actually published. Many entries carry
   * only a CRC32 — roughly a quarter of `Atari - ST.dat` — and would be
   * unreachable through a SHA1 lookup despite us holding the CRC that matches.
   *
   * Candidates reached by a weaker hash are filtered against every stronger
   * hash they carry. That can only ever REJECT: if our SHA1 were present we
   * would have returned at the first step, so a entry carrying a different
   * SHA1 is a different file. It turns a confidently wrong answer into none.
   *
   * Genuinely ambiguous survivors return nothing rather than a guess. Across
   * the shipped DATs exactly two CRC32s are shared by different files, so this
   * is a guard, not a common path.
   */
  identify(hashes: FileHashes): DatMatch | undefined {
    const bySha1 = this.#bySha1.get(hashes.sha1)?.[0]
    if (bySha1 !== undefined) return bySha1

    return single(entries(this.#byMd5.get(hashes.md5), hashes)) ??
      single(entries(this.#byCrc32.get(hashes.crc32), hashes))
  }
}

const entries = (
  found: ReadonlyArray<DatMatch> | undefined,
  hashes: FileHashes
): ReadonlyArray<DatMatch> => (found ?? []).filter((match) => corroborates(match, hashes))

/** One survivor is an identification; several is an ambiguity, not a guess. */
const single = (matches: ReadonlyArray<DatMatch>): DatMatch | undefined =>
  matches.length === 1 ? matches[0] : undefined

const corroborates = (match: DatMatch, hashes: FileHashes): boolean =>
  (match.rom.sha1 === null || match.rom.sha1 === hashes.sha1) &&
  (match.rom.md5 === null || match.rom.md5 === hashes.md5) &&
  (match.rom.crc32 === null || match.rom.crc32 === hashes.crc32)
