import { Schema } from "effect"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { SmartCollection } from "./schema/collection.ts"

const dir = resolve(import.meta.dirname, "../../../seeds")
const seeds = readdirSync(dir).filter((name) => name.endsWith(".json"))

const decode = Schema.decodeUnknownSync(SmartCollection)

// Seeds are ordinary rows the user edits, forks or deletes. Nothing in the code
// branches on them — but a seed that does not decode is a broken example
// shipped as documentation.
describe("seed collections", () => {
  test("there are seeds to check", () => {
    expect(seeds.length).toBeGreaterThan(0)
  })

  test.each(seeds)("%s decodes", (name) => {
    expect(() => decode(JSON.parse(readFileSync(resolve(dir, name), "utf8")))).not.toThrow()
  })

  test("ids are unique, so they can all be loaded at once", () => {
    const ids = seeds.map((name) => decode(JSON.parse(readFileSync(resolve(dir, name), "utf8"))).id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
