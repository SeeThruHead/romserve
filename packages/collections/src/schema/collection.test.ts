import {
  AbsolutePath,
  Count,
  PathTemplate,
  Rating,
  RomFormat,
  Seed,
  SystemSlug
} from "@romserve/kernel"
import { Effect, Schema } from "effect"
import { describe, expect, test } from "vitest"
import { SmartCollection, SmartCollectionRow } from "./collection.ts"
import { type Layout, rulesFor } from "./layout.ts"
import type { CollectionId } from "./primitives.ts"
import type { QueryNode } from "./query.ts"

const layout: Layout = {
  defaults: {
    folderTemplate: PathTemplate.make("/roms/{system}/"),
    filenameTemplate: PathTemplate.make("{title}.{ext}"),
    allowedFormats: null,
    convertFrom: null
  },
  systems: {
    [SystemSlug.make("pcenginecd")]: {
      folderTemplate: PathTemplate.make("/roms/pcecd/"),
      allowedFormats: [RomFormat.make("chd")]
    }
  },
  systemAliases: { [SystemSlug.make("genesis")]: SystemSlug.make("megadrive") },
  ordinalFolders: false,
  sidecars: [],
  sanitize: "none"
}

const base = {
  id: 1 as CollectionId,
  name: "MiSTer",
  query: { filters: [], operators: [] },
  sourceId: null,
  layout,
  path: AbsolutePath.make("/mnt/mister"),
  materialization: "virtual" as const,
  seed: Seed.make(42),
  systemWeights: {},
  genreWeights: {}
}

describe("Layout", () => {
  test("a system with no override inherits defaults", () => {
    expect(rulesFor(layout, SystemSlug.make("snes"))).toEqual(layout.defaults)
  })

  test("a sparse override replaces only the keys it declares", () => {
    const rules = rulesFor(layout, SystemSlug.make("pcenginecd"))
    expect(rules.folderTemplate).toBe("/roms/pcecd/")
    expect(rules.allowedFormats).toEqual(["chd"])
    expect(rules.filenameTemplate).toBe(layout.defaults.filenameTemplate)
  })
})

describe("SmartCollection refinement", () => {
  test("accepts a Fit operator on a materialized collection", () => {
    const collection = {
      ...base,
      materialization: "materialized" as const,
      query: { filters: [], operators: [{ _tag: "Fit" as const, bytes: 256_000_000 }] }
    }
    expect(Schema.decodeUnknownSync(SmartCollection)(collection)).toBeDefined()
  })

  test("rejects a Fit operator on a virtual collection", () => {
    const collection = {
      ...base,
      query: { filters: [], operators: [{ _tag: "Fit" as const, bytes: 256_000_000 }] }
    }
    expect(() => Schema.decodeUnknownSync(SmartCollection)(collection)).toThrow()
  })

  test("rejects an empty path", () => {
    expect(() =>
      Schema.decodeUnknownSync(SmartCollection)({ ...base, path: AbsolutePath.make("") })
    ).toThrow()
  })

  test("rejects a non-positive id", () => {
    expect(() => Schema.decodeUnknownSync(SmartCollection)({ ...base, id: 0 })).toThrow()
  })
})

describe("SmartCollectionRow JSON columns", () => {
  const query: QueryNode = {
    filters: [
      { _tag: "System", systems: [SystemSlug.make("snes"), SystemSlug.make("gb")] },
      { _tag: "Rating", source: "igdb", min: Rating.make(7), max: null },
      { _tag: "NotIn", collectionId: 9 as CollectionId }
    ],
    operators: [{ _tag: "TopN", n: Count.make(100), perSystem: true }]
  }

  test("encodes query and layout to JSON strings and decodes them back", async () => {
    const row = { ...base, query }

    const encoded = await Effect.runPromise(Schema.encodeEffect(SmartCollectionRow)(row))
    expect(typeof encoded.query).toBe("string")
    expect(typeof encoded.layout).toBe("string")

    const decoded = await Effect.runPromise(Schema.decodeEffect(SmartCollectionRow)(encoded))
    expect(decoded).toEqual(row)
  })

  test("rejects malformed JSON in the query column", async () => {
    const encoded = await Effect.runPromise(Schema.encodeEffect(SmartCollectionRow)(base))
    const exit = await Effect.runPromiseExit(
      Schema.decodeEffect(SmartCollectionRow)({ ...encoded, query: "{not json" })
    )
    expect(exit._tag).toBe("Failure")
  })
})
