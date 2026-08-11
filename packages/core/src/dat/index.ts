// DatIndex — O(1) hash-to-game lookup across one or more DAT files

import type { FileHashes } from "../hasher/hasher.ts"
import type { DatFile, DatGame, DatRom } from "./parse.ts"

export type DatMatch = {
  readonly game: DatGame
  readonly rom: DatRom
  readonly datName: string
}

export class DatIndex {
  readonly #bySha1: Map<string, DatMatch>
  readonly #byCrc32: Map<string, DatMatch>
  readonly #byMd5: Map<string, DatMatch>
  readonly #systems: Array<string>
  readonly #size: number

  private constructor(
    bySha1: Map<string, DatMatch>,
    byCrc32: Map<string, DatMatch>,
    byMd5: Map<string, DatMatch>,
    systems: Array<string>,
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

    const indexBy = (key: (match: DatMatch) => string | null): Map<string, DatMatch> =>
      new Map(
        matches
          .filter((match) => key(match) !== null)
          .map((match) => [key(match)!.toLowerCase(), match] as const)
      )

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

  get systems(): ReadonlyArray<string> {
    return this.#systems
  }

  lookupBySha1(sha1: string): DatMatch | undefined {
    return this.#bySha1.get(sha1.toLowerCase())
  }

  lookupByCrc32(crc32: string): DatMatch | undefined {
    return this.#byCrc32.get(crc32.toLowerCase())
  }

  lookupByMd5(md5: string): DatMatch | undefined {
    return this.#byMd5.get(md5.toLowerCase())
  }

  /**
   * Identify a file by whatever the DAT actually published. Many entries carry
   * only a CRC32 — roughly a quarter of `Atari - ST.dat` — and would otherwise
   * be unreachable despite us holding the CRC.
   *
   * A weaker hash is corroborated against every stronger one the entry does
   * carry, so a CRC32 collision resolves itself rather than returning the wrong
   * game. Once identified the file enters the CAS under the SHA1 we computed,
   * and the DAT's gaps stop mattering.
   */
  identify(hashes: FileHashes): DatMatch | undefined {
    const bySha1 = this.#bySha1.get(hashes.sha1)
    if (bySha1 !== undefined) return bySha1

    const byMd5 = this.#byMd5.get(hashes.md5)
    if (byMd5 !== undefined && corroborates(byMd5, hashes)) return byMd5

    const byCrc32 = this.#byCrc32.get(hashes.crc32)
    return byCrc32 !== undefined && corroborates(byCrc32, hashes) ? byCrc32 : undefined
  }
}

const corroborates = (match: DatMatch, hashes: FileHashes): boolean =>
  (match.rom.sha1 === null || match.rom.sha1 === hashes.sha1) &&
  (match.rom.md5 === null || match.rom.md5 === hashes.md5) &&
  (match.rom.crc32 === null || match.rom.crc32 === hashes.crc32)
