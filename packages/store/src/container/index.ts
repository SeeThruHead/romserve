// node:crypto and node:zlib are pure functions of bytes — a hash and an
// inflate. They compute rather than reach, so they are not a capability the
// shell needs to supply.
import { createHash } from "node:crypto"
import { inflateRawSync } from "node:zlib"
import { ByteSize, Crc32, Md5, Sha1 } from "../values.ts"

/** The three digests, over whatever bytes were read. */
export type Digests = {
  readonly sha1: Sha1
  readonly crc32: Crc32
  readonly md5: Md5
}

/**
 * What a file turns out to be when you look inside it.
 *
 * An archive's own hash moves with compression level and timestamps, so it
 * cannot be a game's identity — the member's hash can. This is the reading that
 * separates the two: the blob is the file on disk, the identity is what it
 * contains.
 */
export type ContainerReading =
  | { readonly _tag: "Raw" }
  | {
    readonly _tag: "Archive"
    readonly encoding: "zip" | "chd"
    readonly member: string
    readonly hashes: Digests & { readonly sizeBytes: ByteSize }
  }
  | {
    readonly _tag: "Ambiguous"
    readonly encoding: "zip"
    readonly members: ReadonlyArray<string>
  }

const RAW: ContainerReading = { _tag: "Raw" }

// The end-of-central-directory record, and the entries it points at.
const EOCD_SIGNATURE = 0x06054B50
const CENTRAL_SIGNATURE = 0x02014B50
const LOCAL_SIGNATURE = 0x04034B50
const EOCD_MIN_LENGTH = 22
const STORED = 0
const DEFLATED = 8

type Entry = {
  readonly name: string
  readonly method: number
  readonly compressedSize: number
  readonly localOffset: number
}

/** Last in the file, after a comment of unknown length, so it is searched for. */
const endOfCentralDirectory = (file: Buffer): number => {
  const last = file.length - EOCD_MIN_LENGTH
  const earliest = Math.max(0, last - 0xFFFF)
  const found = Array.from({ length: last - earliest + 1 }, (_, index) => last - index)
    .find((at) => at >= 0 && file.readUInt32LE(at) === EOCD_SIGNATURE)
  return found ?? -1
}

const centralEntries = (file: Buffer, start: number, count: number): ReadonlyArray<Entry> =>
  Array.from({ length: count }).reduce<{ at: number; entries: Array<Entry> }>(
    ({ at, entries }) => {
      if (at + 46 > file.length || file.readUInt32LE(at) !== CENTRAL_SIGNATURE) {
        return { at, entries }
      }
      const nameLength = file.readUInt16LE(at + 28)
      const extraLength = file.readUInt16LE(at + 30)
      const commentLength = file.readUInt16LE(at + 32)
      entries.push({
        name: file.subarray(at + 46, at + 46 + nameLength).toString("utf8"),
        method: file.readUInt16LE(at + 10),
        compressedSize: file.readUInt32LE(at + 20),
        localOffset: file.readUInt32LE(at + 42)
      })
      return { at: at + 46 + nameLength + extraLength + commentLength, entries }
    },
    { at: start, entries: [] }
  ).entries

/** Directories are entries too; a zipped rom set has real files in it. */
const isFile = (entry: Entry): boolean => !entry.name.endsWith("/")

const contentsOf = (file: Buffer, entry: Entry): Buffer => {
  const header = entry.localOffset
  if (file.readUInt32LE(header) !== LOCAL_SIGNATURE) {
    throw new Error(`zip member ${entry.name} has no local header`)
  }
  // The local header repeats the name and extra fields, at its own lengths.
  const start = header + 30 + file.readUInt16LE(header + 26) + file.readUInt16LE(header + 28)
  const raw = file.subarray(start, start + entry.compressedSize)

  if (entry.method === STORED) return Buffer.from(raw)
  if (entry.method === DEFLATED) return inflateRawSync(raw)
  throw new Error(`zip member ${entry.name} uses compression method ${entry.method}`)
}

const crc32Table = Uint32Array.from(
  Array.from({ length: 256 }, (_, byte) =>
    Array.from({ length: 8 }).reduce<number>(
      (c) => (c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1),
      byte
    ) >>> 0)
)

export const crc32Of = (data: Buffer): Crc32 => {
  const value = data.reduce(
    (c, byte) => crc32Table[(c ^ byte) & 0xFF]! ^ (c >>> 8),
    0 ^ 0xFFFFFFFF
  ) ^ 0xFFFFFFFF
  return Crc32.make((value >>> 0).toString(16).padStart(8, "0"))
}

const digestsOf = (data: Buffer): Digests & { readonly sizeBytes: ByteSize } => ({
  sha1: Sha1.make(createHash("sha1").update(data).digest("hex")),
  md5: Md5.make(createHash("md5").update(data).digest("hex")),
  crc32: crc32Of(data),
  sizeBytes: ByteSize.make(data.length)
})

/**
 * Read a file as a container. Anything that is not a zip we understand reads as
 * `Raw`, which is the honest answer: the bytes on disk are the game.
 */
export const readContainer = (bytes: Uint8Array): ContainerReading => {
  const file = Buffer.from(bytes)
  const eocd = endOfCentralDirectory(file)
  if (eocd < 0) return RAW

  const entries = centralEntries(file, file.readUInt32LE(eocd + 16), file.readUInt16LE(eocd + 10))
    .filter(isFile)

  if (entries.length === 0) return RAW
  if (entries.length > 1) {
    return { _tag: "Ambiguous", encoding: "zip", members: entries.map((entry) => entry.name) }
  }

  const only = entries[0]!
  return {
    _tag: "Archive",
    encoding: "zip",
    member: only.name,
    hashes: digestsOf(contentsOf(file, only))
  }
}
