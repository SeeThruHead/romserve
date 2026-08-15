import type { LinkSpec } from "@romserve/projection"
import type { ProjectionPreview } from "@romserve/workflows"

const KIB = 1024

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const

export const humanBytes = (bytes: number): string => {
  const index = Math.min(
    UNITS.length - 1,
    bytes === 0 ? 0 : Math.floor(Math.log(bytes) / Math.log(KIB))
  )
  const scaled = bytes / KIB ** index
  return `${index === 0 ? scaled : scaled.toFixed(1)} ${UNITS[index]}`
}

const folderOf = (spec: LinkSpec): string => {
  const cut = spec.name.lastIndexOf("/")
  return cut < 0 ? "." : spec.name.slice(0, cut)
}

const filenameOf = (spec: LinkSpec): string => spec.name.slice(spec.name.lastIndexOf("/") + 1)

type Folder = {
  readonly folder: string
  readonly specs: ReadonlyArray<LinkSpec>
}

const byFolder = (specs: ReadonlyArray<LinkSpec>): ReadonlyArray<Folder> =>
  Array.from(
    specs.reduce((groups, spec) => {
      const folder = folderOf(spec)
      const existing = groups.get(folder)
      if (existing === undefined) groups.set(folder, [spec])
      else existing.push(spec)
      return groups
    }, new Map<string, Array<LinkSpec>>()),
    ([folder, group]) => ({ folder, specs: group })
  ).toSorted((a, b) => a.folder.localeCompare(b.folder))

const totalBytes = (specs: ReadonlyArray<LinkSpec>): number =>
  specs.reduce((sum, spec) => sum + spec.sizeBytes, 0)

const renderFolder = ({ folder, specs }: Folder): ReadonlyArray<string> => [
  `${folder}/  ${specs.length} file(s), ${humanBytes(totalBytes(specs))}`,
  ...specs
    .map(filenameOf)
    .toSorted((a, b) => a.localeCompare(b))
    .map((name) => `  ${name}`)
]

const renderSkipped = (preview: ProjectionPreview): ReadonlyArray<string> =>
  preview.plan.skipped.length === 0
    ? []
    : [
      "",
      `Skipped ${preview.plan.skipped.length}:`,
      ...preview.plan.skipped.map(
        (skip) => `  ${skip.entry.title} — ${skip.reason}: ${skip.detail}`
      )
    ]

const renderDropped = (preview: ProjectionPreview): ReadonlyArray<string> =>
  preview.dropped.length === 0
    ? []
    : [
      "",
      `Dropped ${preview.dropped.length} to fit the budget:`,
      ...preview.dropped.map((drop) => `  ${drop.entry.title} — ${drop.reason}`)
    ]

const renderCollisions = (preview: ProjectionPreview): ReadonlyArray<string> =>
  preview.plan.collisions.length === 0
    ? []
    : [
      "",
      `Name collisions ${preview.plan.collisions.length} (neither side is written):`,
      ...preview.plan.collisions.map(
        (collision) => `  ${collision.name} — ${collision.titles.join(" | ")}`
      )
    ]

/**
 * What the query actually produces. Skips and collisions are printed as
 * prominently as the tree, because they are the interesting output when a query
 * is wrong and the tree is what you already expected.
 */
export const renderPreview = (preview: ProjectionPreview): string => {
  const folders = byFolder(preview.plan.specs)

  return [
    `${preview.path}  —  collection ${preview.collectionId}`,
    "",
    ...folders.flatMap(renderFolder),
    "",
    `${preview.plan.specs.length} file(s), ${
      humanBytes(totalBytes(preview.plan.specs))
    } across ${folders.length} folder(s); ${preview.resolved} game(s) resolved`,
    ...renderSkipped(preview),
    ...renderDropped(preview),
    ...renderCollisions(preview)
  ].join("\n")
}
