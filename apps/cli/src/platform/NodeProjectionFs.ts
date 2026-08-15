/**
 * The shell's answer to the port `projection` declares. The domain decided the
 * shape — batched, because 200k entries cannot each be a fiber — and the shell
 * decides that "filesystem" means node:fs.
 */
import { ProjectionFailure, ProjectionFs, RelativePath } from "@romserve/projection"
import type { LinkOutcome, LinkRequest, ProjectionEntry } from "@romserve/projection"
import { AbsolutePath } from "@romserve/store"
import { Effect, Layer } from "effect"
import * as fs from "node:fs"
import * as path from "node:path"

const failure = (root: AbsolutePath, cause: unknown): ProjectionFailure =>
  new ProjectionFailure({
    path: root,
    reason: (cause as NodeJS.ErrnoException).code === "ENOSPC" ? "disk-full" : "unwritable",
    detail: cause instanceof Error ? cause.message : String(cause)
  })

const walk = (dir: string, prefix: string): ReadonlyArray<ProjectionEntry> =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry): ReadonlyArray<ProjectionEntry> => {
    const name = RelativePath.make(prefix === "" ? entry.name : `${prefix}/${entry.name}`)
    const full = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      return [{ _tag: "Link", name, target: AbsolutePath.make(fs.readlinkSync(full)) }]
    }
    return entry.isDirectory() ? walk(full, name) : [{ _tag: "Foreign", name }]
  })

const linkOne = (root: AbsolutePath, request: LinkRequest): LinkOutcome => {
  const full = path.join(root, request.name)
  try {
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.rmSync(full, { force: true })
    fs.symlinkSync(request.target, full)
    return { _tag: "Created", name: request.name }
  } catch (cause) {
    return {
      _tag: "Failed",
      name: request.name,
      detail: cause instanceof Error ? cause.message : String(cause)
    }
  }
}

export const layer: Layer.Layer<ProjectionFs> = Layer.succeed(ProjectionFs)({
  read: (root) =>
    Effect.try({
      try: () => (fs.existsSync(root) ? walk(root, "") : []),
      catch: (cause) => failure(root, cause)
    }),

  ensureDirectory: (root) =>
    Effect.try({
      try: () => {
        const stat = fs.existsSync(root) ? fs.statSync(root) : undefined
        if (stat !== undefined && !stat.isDirectory()) {
          throw new ProjectionFailure({
            path: root,
            reason: "not-a-directory",
            detail: "projection path exists and is not a directory"
          })
        }
        fs.mkdirSync(root, { recursive: true })
      },
      catch: (cause) => cause instanceof ProjectionFailure ? cause : failure(root, cause)
    }),

  write: (root, name, contents) =>
    Effect.try({
      try: () => {
        const full = path.join(root, name)
        fs.mkdirSync(path.dirname(full), { recursive: true })
        fs.writeFileSync(full, contents)
      },
      catch: (cause) => failure(root, cause)
    }),

  link: (root, requests) =>
    Effect.try({
      try: () => requests.map((request) => linkOne(root, request)),
      catch: (cause) => failure(root, cause)
    }),

  remove: (root, names) =>
    Effect.try({
      try: () => names.map((name) => fs.rmSync(path.join(root, name), { force: true })).length,
      catch: (cause) => failure(root, cause)
    })
})
