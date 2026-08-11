import {
  AbsolutePath,
  ByteSize,
  Count,
  PathTemplate,
  Rating,
  RelativePath,
  RomFormat,
  Seed,
  SystemSlug
} from "@romserve/kernel"
import { Effect, Schema } from "effect"
import { describe, expect, test } from "vitest"
import { MaterializedCollectionRow, SmartCollection, SmartCollectionRow } from "./collection.ts"
import type { VirtualCollection } from "./collection.ts"
import { type Layout, rulesFor } from "./layout.ts"
import type { CollectionId } from "./primitives.ts"
import type { MaterializedQuery } from "./query.ts"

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
  systemAliases: { [SystemSlug.make("genesis")]: RelativePath.make("megadrive") },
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
  materialization: "materialized" as const,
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

  test("a virtual collection cannot be given a Fit operator — it does not typecheck", () => {
    const fit = { _tag: "Fit" as const, bytes: ByteSize.make(256_000_000) }

    const virtual: VirtualCollection = {
      ...base,
      materialization: "virtual",
      query: {
        filters: [],
        // @ts-expect-error Fit is not a member of a virtual collection's operators
        operators: [fit]
      }
    }

    expect(virtual).toBeDefined()
  })

  test("untrusted data claiming virtual + Fit is rejected on decode", () => {
    const row = {
      ...base,
      materialization: "virtual",
      query: JSON.stringify({
        filters: [],
        operators: [{ _tag: "Fit", bytes: 256_000_000 }]
      })
    }
    expect(() => Schema.decodeUnknownSync(SmartCollectionRow)(row)).toThrow()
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

describe("MaterializedCollectionRow JSON columns", () => {
  const query: MaterializedQuery = {
    filters: [
      { _tag: "System", systems: [SystemSlug.make("snes"), SystemSlug.make("gb")] },
      { _tag: "Rating", source: "igdb", min: Rating.make(7), max: null },
      { _tag: "NotIn", collectionId: 9 as CollectionId }
    ],
    operators: [{ _tag: "TopN", n: Count.make(100), perSystem: true }]
  }

  test("encodes query and layout to JSON strings and decodes them back", async () => {
    const row = { ...base, query }

    const encoded = await Effect.runPromise(Schema.encodeEffect(MaterializedCollectionRow)(row))
    expect(typeof encoded.query).toBe("string")
    expect(typeof encoded.layout).toBe("string")

    const decoded = await Effect.runPromise(Schema.decodeEffect(MaterializedCollectionRow)(encoded))
    expect(decoded).toEqual(row)
  })

  test("rejects malformed JSON in the query column", async () => {
    const encoded = await Effect.runPromise(Schema.encodeEffect(MaterializedCollectionRow)(base))
    const exit = await Effect.runPromiseExit(
      Schema.decodeEffect(MaterializedCollectionRow)({ ...encoded, query: "{not json" })
    )
    expect(exit._tag).toBe("Failure")
  })
})
