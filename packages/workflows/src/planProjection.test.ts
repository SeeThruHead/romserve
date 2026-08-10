import type { Candidate, Layout } from "@romserve/collections"
import { describe, expect, test } from "vitest"
import { planProjection } from "./planProjection.ts"

const sha = (n: number): string => String(n).padStart(40, "0")

const candidate = (n: number, overrides: Partial<Candidate> = {}): Candidate => ({
  sha1: sha(n),
  gameId: n,
  system: "snes",
  title: `Game ${n}`,
  format: "sfc",
  region: "usa",
  sizeBytes: 1024,
  ratingIgdb: null,
  ratingMoby: null,
  ratingUser: null,
  tags: [],
  favorited: false,
  status: null,
  ...overrides
})

const layout = (overrides: Partial<Layout> = {}): Layout => ({
  defaults: {
    folderTemplate: "/roms/{system}/",
    filenameTemplate: "{title}.{ext}",
    allowedFormats: null,
    convertFrom: null
  },
  systems: {},
  systemAliases: {},
  ordinalFolders: false,
  sidecars: [],
  sanitize: "none",
  ...overrides
})

describe("planProjection", () => {
  test("renders folder and filename templates", () => {
    const { specs } = planProjection([candidate(1)], layout())
    expect(specs[0]!.name).toBe("roms/snes/Game 1.sfc")
  })

  test("systemAliases map the canonical slug to the folder's slug", () => {
    const { specs } = planProjection(
      [candidate(1, { system: "genesis", format: "md" })],
      layout({ systemAliases: { genesis: "megadrive" } })
    )
    expect(specs[0]!.name).toBe("roms/megadrive/Game 1.md")
  })

  test("a sparse per-system override wins over defaults", () => {
    const { specs } = planProjection(
      [candidate(1, { system: "pcenginecd", format: "chd" })],
      layout({
        systems: { pcenginecd: { folderTemplate: "/roms/pcecd/" } }
      })
    )
    expect(specs[0]!.name).toBe("roms/pcecd/Game 1.chd")
  })

  test("{region} renders and an absent region collapses cleanly", () => {
    const withRegion = planProjection(
      [candidate(1)],
      layout({
        defaults: {
          folderTemplate: "/roms/{system}/",
          filenameTemplate: "{title} ({region}).{ext}",
          allowedFormats: null,
          convertFrom: null
        }
      })
    )
    expect(withRegion.specs[0]!.name).toBe("roms/snes/Game 1 (usa).sfc")

    const withoutRegion = planProjection(
      [candidate(1, { region: null })],
      layout({
        defaults: {
          folderTemplate: "/roms/{system}/",
          filenameTemplate: "{title}{region}.{ext}",
          allowedFormats: null,
          convertFrom: null
        }
      })
    )
    expect(withoutRegion.specs[0]!.name).toBe("roms/snes/Game 1.sfc")
  })

  describe("formats", () => {
    const restrictive = layout({
      defaults: {
        folderTemplate: "/roms/{system}/",
        filenameTemplate: "{title}.{ext}",
        allowedFormats: ["sfc"],
        convertFrom: { smc: "sfc", fds: null }
      }
    })

    test("an allowed format passes through", () => {
      const { skipped, specs } = planProjection([candidate(1)], restrictive)
      expect(specs).toHaveLength(1)
      expect(skipped).toEqual([])
    })

    test("a declared conversion changes the rendered extension", () => {
      const { specs } = planProjection([candidate(1, { format: "smc" })], restrictive)
      expect(specs[0]!.name).toBe("roms/snes/Game 1.sfc")
    })

    test("a null conversion skips the game entirely", () => {
      const { skipped, specs } = planProjection([candidate(1, { format: "fds" })], restrictive)
      expect(specs).toEqual([])
      expect(skipped[0]!.reason).toBe("conversion-declined")
    })

    test("an undeclared format is skipped and reported", () => {
      const { skipped, specs } = planProjection([candidate(1, { format: "zip" })], restrictive)
      expect(specs).toEqual([])
      expect(skipped[0]!.reason).toBe("format-not-allowed")
    })
  })

  describe("fat32 sanitising", () => {
    const fat = layout({ sanitize: "fat32" })

    test("illegal characters are replaced", () => {
      const { specs } = planProjection(
        [candidate(1, { title: "Pro?Wrestling: \"Star\" <2>" })],
        fat
      )
      expect(specs[0]!.name).toBe("roms/snes/Pro_Wrestling_ _Star_ _2_.sfc")
    })

    test("a trailing dot is stripped", () => {
      const { specs } = planProjection([candidate(1, { title: "Mr. Do." })], fat)
      expect(specs[0]!.name).toBe("roms/snes/Mr. Do.sfc")
    })

    test("a reserved device name is prefixed", () => {
      const { specs } = planProjection([candidate(1, { title: "CON" })], fat)
      expect(specs[0]!.name).toBe("roms/snes/_CON.sfc")
    })

    test("sanitising does not run when the layout does not ask for it", () => {
      const { specs } = planProjection([candidate(1, { title: "Pro?Wrestling" })], layout())
      expect(specs[0]!.name).toBe("roms/snes/Pro?Wrestling.sfc")
    })
  })

  test("two games rendering to one name are reported with both titles", () => {
    const { collisions } = planProjection(
      [
        candidate(1, { title: "Zelda" }),
        candidate(2, { title: "Zelda" }),
        candidate(3, { title: "Mario" })
      ],
      layout()
    )

    expect(collisions).toHaveLength(1)
    expect(collisions[0]!.name).toBe("roms/snes/Zelda.sfc")
    expect(collisions[0]!.titles).toEqual(["Zelda", "Zelda"])
  })

  test("the same blob under one name is not a collision", () => {
    const { collisions } = planProjection([candidate(1), candidate(1)], layout())
    expect(collisions).toEqual([])
  })

  test("is pure: same input renders the same output", () => {
    const candidates = Array.from({ length: 50 }, (_, i) => candidate(i))
    const first = planProjection(candidates, layout())
    const second = planProjection(candidates, layout())
    expect(first.specs).toEqual(second.specs)
  })
})
