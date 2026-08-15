import { DatCatalogLive } from "@romserve/catalog"
import { AbsolutePath, HasherLive } from "@romserve/store"
import { Effect, Layer } from "effect"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { dryRunImport, renderPlan } from "./commands/import.ts"
import * as NodeDatSource from "./platform/NodeDatSource.ts"
import * as NodeFiles from "./platform/NodeFiles.ts"

const fixtures = resolve(import.meta.dirname, "../test/fixtures")
const romsDir = resolve(fixtures, "roms")
const catalogDir = resolve(fixtures, "catalog/dats")

describe("dry-run import", () => {
  test("classifies a matched and an unknown file", async () => {
    const plan = await Effect.runPromise(
      dryRunImport(AbsolutePath.make(romsDir)).pipe(
        Effect.provide(DatCatalogLive.pipe(Layer.provide(NodeDatSource.layer(catalogDir)))),
        Effect.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer)))
      )
    )
    expect(plan).toHaveLength(2)
    const byName = new Map(plan.map((p) => [p.filename, p]))
    const hello = byName.get("hello.txt")!
    expect(hello._tag).toBe("Matched")
    expect(hello.sha1).toBe("22596363b3de40b06f981fb85d82312e8c0ed511")
    expect(hello.casPath).toBe(
      "store/22/22596363b3de40b06f981fb85d82312e8c0ed511"
    )
    if (hello._tag === "Matched") {
      expect(hello.datName).toBe("Test System")
      expect(hello.canonicalName).toBe("hello.bin")
    }
    const unknown = byName.get("unknown.bin")!
    expect(unknown._tag).toBe("Unknown")
  })

  test("renderPlan returns a non-empty multi-line table", async () => {
    const plan = await Effect.runPromise(
      dryRunImport(AbsolutePath.make(romsDir)).pipe(
        Effect.provide(DatCatalogLive.pipe(Layer.provide(NodeDatSource.layer(catalogDir)))),
        Effect.provide(HasherLive.pipe(Layer.provide(NodeFiles.layer)))
      )
    )
    const text = renderPlan(plan)
    const lines = text.split("\n").filter((l) => l.length > 0)
    expect(lines.length).toBeGreaterThanOrEqual(3)
    expect(text).toContain("hello.txt")
    expect(text).toContain("MATCHED")
    expect(text).toContain("UNKNOWN")
  })
})
