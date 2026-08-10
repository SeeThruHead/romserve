// DatIndex — O(1) hash-to-game lookup across one or more DAT files

import type { DatFile, DatGame, DatRom } from "./parse.ts"

export type DatMatch = {
  readonly game: DatGame
  readonly rom: DatRom
  readonly system: string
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
    const bySha1 = new Map<string, DatMatch>()
    const byCrc32 = new Map<string, DatMatch>()
    const byMd5 = new Map<string, DatMatch>()
    const systems: Array<string> = []
    let size = 0

    for (const dat of dats) {
      const system = dat.header.name
      systems.push(system)

      for (const game of dat.games) {
        size++
        for (const rom of game.roms) {
          const match: DatMatch = { game, rom, system }
          bySha1.set(rom.sha1.toLowerCase(), match)
          byCrc32.set(rom.crc32.toLowerCase(), match)
          byMd5.set(rom.md5.toLowerCase(), match)
        }
      }
    }

    return new DatIndex(bySha1, byCrc32, byMd5, systems, size)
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
}
