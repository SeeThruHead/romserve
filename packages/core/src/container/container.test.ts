import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { readContainer } from "./index.ts"

const fixtures = resolve(import.meta.dirname, "../../test/fixtures/container")
const at = (name: string) => readFileSync(resolve(fixtures, name))

// The zips are made by the system `zip`, not by us, so the reader is checked
// against another implementation rather than against its own output.
const GAME_SHA1 = "00ac137fa46e7245d6f1025c337383fe5d609628"

describe("readContainer", () => {
  test("a rom that is not an archive reads as raw", () => {
    expect(readContainer(at("game.sfc"))._tag).toBe("Raw")
  })

  // The archive's own hash moves with compression level and timestamps; the
  // member's does not. Identity has to come from the member.
  test("a deflated archive yields its member's hash", () => {
    const reading = readContainer(at("single.zip"))

    expect(reading._tag).toBe("Archive")
    if (reading._tag !== "Archive") return
    expect(reading.encoding).toBe("zip")
    expect(reading.member).toBe("game.sfc")
    expect(reading.hashes.sha1).toBe(GAME_SHA1)
  })

  test("a stored archive yields the same hash as a deflated one", () => {
    const deflated = readContainer(at("single.zip"))
    const stored = readContainer(at("stored.zip"))

    expect(stored._tag).toBe("Archive")
    if (stored._tag !== "Archive" || deflated._tag !== "Archive") return
    expect(stored.hashes.sha1).toBe(deflated.hashes.sha1)
  })

  test("the member's size is the uncompressed size", () => {
    const reading = readContainer(at("single.zip"))

    if (reading._tag !== "Archive") throw new Error("expected an archive")
    expect(reading.hashes.sizeBytes).toBe(at("game.sfc").length)
  })

  // Two roms in one archive is a question we cannot answer alone: which one is
  // the game? Report it rather than picking.
  test("an archive holding more than one member is reported, not guessed at", () => {
    const reading = readContainer(at("multi.zip"))

    expect(reading._tag).toBe("Ambiguous")
    if (reading._tag !== "Ambiguous") return
    expect(reading.members.toSorted()).toEqual(["game.sfc", "other.sfc"])
  })
})
