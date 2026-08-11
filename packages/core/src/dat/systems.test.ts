import { readdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { DatName } from "./parse.ts"
import { systemForDat } from "./systems.ts"

const DATS_DIR = resolve(import.meta.dirname, "../../../catalog/dats")

const headerNames = async (): Promise<ReadonlyArray<string>> => {
  const dirs = await readdir(DATS_DIR)
  const files = await Promise.all(
    dirs.map(async (dir) =>
      (await readdir(join(DATS_DIR, dir)))
        .filter((name) => name.endsWith(".dat"))
        .map((name) => join(DATS_DIR, dir, name))
    )
  )
  return Promise.all(
    files.flat().map(async (path) => {
      const text = await readFile(path, "utf8")
      const xml = /<name>([^<]+)<\/name>/.exec(text)
      const cmp = /name\s+"([^"]+)"/.exec(text)
      return (xml?.[1] ?? cmp?.[1] ?? "").trim()
    })
  )
}

describe("systemForDat", () => {
  test("maps a published DAT name to the system it describes", () => {
    expect(systemForDat(DatName.make("Nintendo - Super Nintendo Entertainment System")))
      .toBe("snes")
    expect(systemForDat(DatName.make("Sega - Mega Drive - Genesis"))).toBe("genesis")
    expect(systemForDat(DatName.make("NEC - PC Engine - TurboGrafx 16"))).toBe("pcengine")
    expect(systemForDat(DatName.make("Sony - PlayStation"))).toBe("psx")
  })

  test("a DAT it has never heard of maps to nothing, rather than guessing", () => {
    expect(systemForDat(DatName.make("Acme - Imaginary Machine"))).toBe(null)
  })

  // The mapping exists so that identifying a file decides its system. A shipped
  // DAT with no entry is a file we can identify and then cannot file anywhere,
  // which is the failure this whole ticket is about.
  test("every DAT we ship maps to a system", async () => {
    const unmapped = (await headerNames()).filter((name) =>
      name !== "" && systemForDat(DatName.make(name)) === null
    )
    expect(unmapped).toEqual([])
  })
})
