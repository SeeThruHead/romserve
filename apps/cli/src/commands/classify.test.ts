import { DatIndex, type DatName, type Digests } from "@romserve/catalog"
import { AbsolutePath, ByteSize, Crc32, Md5, Sha1, SystemSlug } from "@romserve/kernel"
import { type ContainerReading, type FileHashes, readContainer } from "@romserve/store"
import { Option } from "effect"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { buildClassifier } from "./import.ts"

/** What the catalog needs to identify a file. */
const digests = (n: string): Digests => ({
  sha1: Sha1.make(n.repeat(40).slice(0, 40)),
  crc32: Crc32.make(n.repeat(8).slice(0, 8)),
  md5: Md5.make(n.repeat(32).slice(0, 32))
})

/** What the store's hasher produces: those digests, plus what the store adds. */
const hashes = (n: string): FileHashes => ({
  ...digests(n),
  sizeBytes: ByteSize.make(1024)
})

const known = hashes("a")
const knownDigests = digests("a")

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
        crc32: knownDigests.crc32,
        md5: knownDigests.md5,
        sha1: knownDigests.sha1
      }]
    }]
  } as never)

  return {
    identify: (h: Digests) => Option.fromNullishOr(index.identify(h)),
    lookupBySha1: (s: Sha1) => Option.fromNullishOr(index.lookupBySha1(s)),
    lookupByCrc32: (c: Crc32) => Option.fromNullishOr(index.lookupByCrc32(c)),
    lookupByMd5: (m: Md5) => Option.fromNullishOr(index.lookupByMd5(m)),
    systems: index.systems,
    size: index.size
  }
}

const source = AbsolutePath.make("/roms/whatever/a.sfc")
const RAW: ContainerReading = { _tag: "Raw" }

describe("buildClassifier", () => {
  // The imported system is a fallback, not the answer. A file the DATs identify
  // knows better than the folder it happened to be sitting in.
  test("an identified file takes its system from the DAT that matched it", () => {
    const classify = buildClassifier(
      catalogOf("Nintendo - Super Nintendo Entertainment System"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: known, container: RAW }).system).toBe("snes")
  })

  test("a file no DAT knows falls back to the imported system", () => {
    const classify = buildClassifier(
      catalogOf("Nintendo - Super Nintendo Entertainment System"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: hashes("b"), container: RAW }).system).toBe("genesis")
  })

  // An unmapped DAT must not silently override with nothing.
  test("a match from a DAT we cannot place falls back rather than losing the system", () => {
    const classify = buildClassifier(
      catalogOf("Acme - Imaginary Machine"),
      SystemSlug.make("genesis")
    )

    expect(classify({ path: source, hashes: known, container: RAW }).system).toBe("genesis")
  })
})

describe("a zipped rom", () => {
  const zipped = resolve(
    import.meta.dirname,
    "../../../../packages/store/test/fixtures/container/single.zip"
  )
  const member = Sha1.make("00ac137fa46e7245d6f1025c337383fe5d609628")

  // The archive is the blob; the member is the game. The archive's own hash
  // moves with compression level, so it can never be an identity.
  test("is identified by its member and stored as an archive", () => {
    const classify = buildClassifier(catalogOf("nes"), SystemSlug.make("snes"))
    const outcome = classify({
      path: AbsolutePath.make(zipped),
      hashes: { ...hashes("d"), sizeBytes: ByteSize.make(200) },
      container: readContainer(readFileSync(zipped))
    })

    expect(outcome.encoding).toBe("zip")
    expect(outcome.canonicalSha1).toBe(member)
    expect(outcome.sha1).toBe(hashes("d").sha1)
  })

  test("a raw rom keeps one hash for both", () => {
    const classify = buildClassifier(catalogOf("nes"), SystemSlug.make("snes"))
    const outcome = classify({ path: source, hashes: known, container: RAW })

    expect(outcome.encoding).toBe("raw")
    expect(outcome.canonicalSha1).toBe(outcome.sha1)
  })
})
