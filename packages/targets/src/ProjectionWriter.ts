import { Context, Data } from "effect"
import type { Effect } from "effect"
import type { FailedSpec, LinkSpec, ProjectionReport } from "./schema/projection.ts"

export const CHUNK_SIZE = 5000

export class ProjectionFailure extends Data.TaggedError("ProjectionFailure")<{
  readonly path: string
  readonly reason: "unwritable" | "disk-full" | "not-a-directory"
  readonly detail: string
}> {
  override get message(): string {
    return `projection failed at ${this.path}: ${this.reason} (${this.detail})`
  }
}

export type Collisions = {
  readonly unique: ReadonlyArray<LinkSpec>
  readonly failed: ReadonlyArray<FailedSpec>
}

export const partitionCollisions = (specs: ReadonlyArray<LinkSpec>): Collisions => {
  const byName = new Map<string, Array<LinkSpec>>()
  for (const spec of specs) {
    const existing = byName.get(spec.name)
    if (existing === undefined) byName.set(spec.name, [spec])
    else existing.push(spec)
  }

  const unique: Array<LinkSpec> = []
  const failed: Array<FailedSpec> = []

  for (const [name, group] of byName) {
    const distinct = new Set(group.map((s) => s.sha1))
    if (distinct.size === 1) {
      unique.push(group[0]!)
      continue
    }
    for (const spec of group) {
      failed.push({
        spec,
        reason: "name-collision",
        detail: `${distinct.size} different blobs render to "${name}": ${
          [...distinct].toSorted().join(", ")
        }`
      })
    }
  }

  return { unique, failed }
}

export const chunk = <A>(
  items: ReadonlyArray<A>,
  size: number
): ReadonlyArray<ReadonlyArray<A>> => {
  if (items.length <= size) return items.length === 0 ? [] : [items]
  const out: Array<ReadonlyArray<A>> = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export class ProjectionWriter extends Context.Service<ProjectionWriter, {
  readonly project: (
    path: string,
    specs: ReadonlyArray<LinkSpec>
  ) => Effect.Effect<ProjectionReport, ProjectionFailure>
  readonly reconcile: (
    path: string,
    desired: ReadonlyArray<LinkSpec>
  ) => Effect.Effect<ProjectionReport, ProjectionFailure>
}>()("targets/ProjectionWriter") {}
