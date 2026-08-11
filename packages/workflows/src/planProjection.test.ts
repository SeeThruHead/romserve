import type { Layout, LibraryEntry } from "@romserve/collections"
import {
  ByteSize,
  PathTemplate,
  Region,
  RelativePath,
  RomFormat,
  Sha1,
  SystemSlug
} from "@romserve/kernel"
import { describe, expect, test } from "vitest"
import { planProjection } from "./planProjection.ts"

const sha = (n: number): Sha1 => Sha1.make(String(n).padStart(40, "0"))

const entry = (n: number, overrides: Partial<LibraryEntry> = {}): LibraryEntry => ({
  sha1: sha(n),
  system: SystemSlug.make("snes"),
  title: `Game ${n}`,
  format: RomFormat.make("sfc"),
  region: Region.make("usa"),
  sizeBytes: ByteSize.make(1024),
  ratings: { igdb: null, moby: null, user: null },
  tags: [],
  favorited: false,
  status: null,
  ...overrides
})

const layout = (overrides: Partial<Layout> = {}): Layout => ({
  defaults: {
    folderTemplate: PathTemplate.make("/roms/{system}/"),
    filenameTemplate: PathTemplate.make("{title}.{ext}"),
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
    const { specs } = planProjection([entry(1)], layout())
    expect(specs[0]!.name).toBe("roms/snes/Game 1.sfc")
  })

  test("systemAliases map the canonical slug to the folder's slug", () => {
    const { specs } = planProjection(
      [entry(1, { system: SystemSlug.make("genesis"), format: RomFormat.make("md") })],
      layout({ systemAliases: { [SystemSlug.make("genesis")]: RelativePath.make("megadrive") } })
    )
    expect(specs[0]!.name).toBe("roms/megadrive/Game 1.md")
  })

  test("a sparse per-system override wins over defaults", () => {
    const { specs } = planProjection(
      [entry(1, { system: SystemSlug.make("pcenginecd"), format: RomFormat.make("chd") })],
      layout({
        systems: {
          [SystemSlug.make("pcenginecd")]: { folderTemplate: PathTemplate.make("/roms/pcecd/") }
        }
      })
    )
    expect(specs[0]!.name).toBe("roms/pcecd/Game 1.chd")
  })

  test("{region} renders and an absent region collapses cleanly", () => {
    const withRegion = planProjection(
      [entry(1)],
      layout({
        defaults: {
          folderTemplate: PathTemplate.make("/roms/{system}/"),
          filenameTemplate: PathTemplate.make("{title} ({region}).{ext}"),
          allowedFormats: null,
          convertFrom: null
        }
      })
    )
    expect(withRegion.specs[0]!.name).toBe("roms/snes/Game 1 (usa).sfc")

    const withoutRegion = planProjection(
      [entry(1, { region: null })],
      layout({
        defaults: {
          folderTemplate: PathTemplate.make("/roms/{system}/"),
          filenameTemplate: PathTemplate.make("{title}{region}.{ext}"),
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
        folderTemplate: PathTemplate.make("/roms/{system}/"),
        filenameTemplate: PathTemplate.make("{title}.{ext}"),
        allowedFormats: [RomFormat.make("sfc")],
        convertFrom: {
          [RomFormat.make("smc")]: { _tag: "ConvertTo" as const, format: RomFormat.make("sfc") },
          [RomFormat.make("fds")]: { _tag: "Skip" as const }
        }
      }
    })

    test("an allowed format passes through", () => {
      const { skipped, specs } = planProjection([entry(1)], restrictive)
      expect(specs).toHaveLength(1)
      expect(skipped).toEqual([])
    })

    test("a declared conversion changes the rendered extension", () => {
      const { specs } = planProjection(
        [entry(1, { format: RomFormat.make("smc") })],
        restrictive
      )
      expect(specs[0]!.name).toBe("roms/snes/Game 1.sfc")
    })

    test("a null conversion skips the game entirely", () => {
      const { skipped, specs } = planProjection(
        [entry(1, { format: RomFormat.make("fds") })],
        restrictive
      )
      expect(specs).toEqual([])
      expect(skipped[0]!.reason).toBe("conversion-declined")
    })

    test("an undeclared format is skipped and reported", () => {
      const { skipped, specs } = planProjection(
        [entry(1, { format: RomFormat.make("zip") })],
        restrictive
      )
      expect(specs).toEqual([])
      expect(skipped[0]!.reason).toBe("format-not-allowed")
    })
  })

  describe("fat32 sanitising", () => {
    const fat = layout({ sanitize: "fat32" })

    test("illegal characters are replaced", () => {
      const { specs } = planProjection(
        [entry(1, { title: "Pro?Wrestling: \"Star\" <2>" })],
        fat
      )
      expect(specs[0]!.name).toBe("roms/snes/Pro_Wrestling_ _Star_ _2_.sfc")
    })

    test("a trailing dot is stripped", () => {
      const { specs } = planProjection([entry(1, { title: "Mr. Do." })], fat)
      expect(specs[0]!.name).toBe("roms/snes/Mr. Do.sfc")
    })

    test("a reserved device name is prefixed", () => {
      const { specs } = planProjection([entry(1, { title: "CON" })], fat)
      expect(specs[0]!.name).toBe("roms/snes/_CON.sfc")
    })

    test("sanitising does not run when the layout does not ask for it", () => {
      const { specs } = planProjection([entry(1, { title: "Pro?Wrestling" })], layout())
      expect(specs[0]!.name).toBe("roms/snes/Pro?Wrestling.sfc")
    })
  })

  test("two games rendering to one name are reported with both titles", () => {
    const { collisions } = planProjection(
      [
        entry(1, { title: "Zelda" }),
        entry(2, { title: "Zelda" }),
        entry(3, { title: "Mario" })
      ],
      layout()
    )

    expect(collisions).toHaveLength(1)
    expect(collisions[0]!.name).toBe("roms/snes/Zelda.sfc")
    expect(collisions[0]!.titles).toEqual(["Zelda", "Zelda"])
  })

  test("the same blob under one name is not a collision", () => {
    const { collisions } = planProjection([entry(1), entry(1)], layout())
    expect(collisions).toEqual([])
  })

  test("is pure: same input renders the same output", () => {
    const entries = Array.from({ length: 50 }, (_, i) => entry(i))
    const first = planProjection(entries, layout())
    const second = planProjection(entries, layout())
    expect(first.specs).toEqual(second.specs)
  })
})

// GDEMU wants sequentially numbered directories, one game each, rather than
// named files. If the template system cannot express that without a special
// case in code, the template system is wrong.
describe("ordinal folders", () => {
  const gdemu = layout({
    defaults: {
      folderTemplate: PathTemplate.make("{ordinal}/"),
      filenameTemplate: PathTemplate.make("disc.{ext}"),
      allowedFormats: null,
      convertFrom: null
    },
    ordinalFolders: true
  })

  test("each game lands in its own numbered folder", () => {
    const { specs } = planProjection([entry(1), entry(2), entry(3)], gdemu)

    expect(specs.map((s) => s.name)).toEqual([
      "01/disc.sfc",
      "02/disc.sfc",
      "03/disc.sfc"
    ])
  })

  test("numbering is zero-padded past nine", () => {
    const many = Array.from({ length: 11 }, (_, i) => entry(i + 1))

    expect(planProjection(many, gdemu).specs.at(-1)!.name).toBe("11/disc.sfc")
  })

  test("without ordinalFolders the token is left alone", () => {
    const { specs } = planProjection(
      [entry(1)],
      layout({
        defaults: {
          folderTemplate: PathTemplate.make("{ordinal}/"),
          filenameTemplate: PathTemplate.make("disc.{ext}"),
          allowedFormats: null,
          convertFrom: null
        }
      })
    )

    expect(specs[0]!.name).toBe("{ordinal}/disc.sfc")
  })
})
