import { DatIndex, type DatName, type FileHashes } from "@romserve/core"
import { AbsolutePath, ByteSize, Crc32, Md5, Sha1, SystemSlug } from "@romserve/kernel"
import { Option } from "effect"
import { describe, expect, test } from "vitest"
import { buildClassifier } from "./import.ts"

const hashes = (n: string): FileHashes => ({
  sha1: Sha1.make(n.repeat(40).slice(0, 40)),
  crc32: Crc32.make(n.repeat(8).slice(0, 8)),
  md5: Md5.make(n.repeat(32).slice(0, 32)),
  sizeBytes: ByteSize.make(1024)
})

const known = hashes("a")

const catalogOf = (datName: string) => {
  const index = DatIndex.from({
    header: {
      name: datName as DatName,
      description: datName,
      version: "1"
    },
    games: [{
      name: "A Game (USA)",
      description: "A Game (USA)",
      roms: [{
        name: "a.sfc",
        size: 1024,
        crc32: known.crc32,
        md5: known.md5,
        sha1: known.sha1
      }]
    }]
  } as never)

  return {
    identify: (h: FileHashes) => Option.fromNullishOr(index.identify(h)),
    lookupBySha1: (s: Sha1) => Option.fromNullishOr(index.lookupBySha1(s)),
    lookupByCrc32: (c: Crc32) => Option.fromNullishOr(index.lookupByCrc32(c)),
    lookupByMd5: (m: Md5) => Option.fromNullishOr(index.lookupByMd5(m)),
    systems: index.systems,
    size: index.size
  }
}

const source = AbsolutePath.make("/roms/whatever/a.sfc")

describe("buildClassifier", () => {
  // The imported system is a fallback, not the answer. A file the DATs identify
  // knows better than the folder it happened to be sitting in.
  test("an identified file takes its system from the DAT that matched it", () => {
    const classify = buildClassifier(
      catalogOf("Nintendo - Super Nintendo Entertainment System"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: known }).system).toBe("snes")
  })

  test("a file no DAT knows falls back to the imported system", () => {
    const classify = buildClassifier(
      catalogOf("Nintendo - Super Nintendo Entertainment System"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: hashes("b") }).system).toBe("genesis")
  })

  // An unmapped DAT must not silently override with nothing.
  test("a match from a DAT we cannot place falls back rather than losing the system", () => {
    const classify = buildClassifier(
      catalogOf("Acme - Imaginary Machine"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: known }).system).toBe("genesis")
  })
})
