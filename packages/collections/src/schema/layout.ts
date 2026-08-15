import { Schema } from "effect"
import { PathTemplate, RelativePath, RomFormat } from "../values.ts"
import { SystemSlug } from "./primitives.ts"

export const Sanitize = Schema.Literals(["none", "fat32"])
export type Sanitize = typeof Sanitize.Type

export const SidecarFormat = Schema.Literals(["es-de-gamelist", "gdemu-menu", "m3u"])
export type SidecarFormat = typeof SidecarFormat.Type

export const Sidecar = Schema.Struct({
  format: SidecarFormat,
  path: RelativePath
})
export type Sidecar = typeof Sidecar.Type

export const ConvertTarget = Schema.TaggedUnion({
  ConvertTo: { format: RomFormat },
  Skip: {}
})
export type ConvertTarget = typeof ConvertTarget.Type

export const LayoutRules = Schema.Struct({
  folderTemplate: PathTemplate,
  filenameTemplate: PathTemplate,
  allowedFormats: Schema.NullOr(Schema.Array(RomFormat)),
  convertFrom: Schema.NullOr(Schema.Record(RomFormat, ConvertTarget))
})
export type LayoutRules = typeof LayoutRules.Type

const PartialLayoutRules = Schema.Struct({
  folderTemplate: Schema.optional(PathTemplate),
  filenameTemplate: Schema.optional(PathTemplate),
  allowedFormats: Schema.optional(Schema.NullOr(Schema.Array(RomFormat))),
  convertFrom: Schema.optional(Schema.NullOr(Schema.Record(RomFormat, ConvertTarget)))
})
export type PartialLayoutRules = typeof PartialLayoutRules.Type

export const Layout = Schema.Struct({
  defaults: LayoutRules,
  // Both partial: a layout overrides the systems it cares about and inherits
  // the defaults for the rest.
  systems: Schema.Record(SystemSlug, Schema.optional(PartialLayoutRules)),
  // The folder a device expects for a system, not another system: a MiSTer
  // wants genesis under `megadrive/`. It is a path segment and is typed as one
  // — calling it a SystemSlug said `megadrive` was a system you could import
  // into, which it is not.
  systemAliases: Schema.Record(SystemSlug, Schema.optional(RelativePath)),
  ordinalFolders: Schema.Boolean,
  sidecars: Schema.Array(Sidecar),
  sanitize: Sanitize
})
export type Layout = typeof Layout.Type

export const rulesFor = (layout: Layout, system: SystemSlug): LayoutRules => {
  const override = layout.systems[system]
  if (override === undefined) return layout.defaults
  return {
    folderTemplate: override.folderTemplate ?? layout.defaults.folderTemplate,
    filenameTemplate: override.filenameTemplate ?? layout.defaults.filenameTemplate,
    allowedFormats: override.allowedFormats ?? layout.defaults.allowedFormats,
    convertFrom: override.convertFrom ?? layout.defaults.convertFrom
  }
}

export const aliasFor = (layout: Layout, system: SystemSlug): string =>
  layout.systemAliases[system] ?? system
