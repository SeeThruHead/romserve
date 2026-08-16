import { Context, Schema } from "effect"
import type { Effect } from "effect"
import type { FailedSpec, LinkSpec, ProjectionReport } from "./schema/projection.ts"
import type { AbsolutePath } from "./values.ts"

export const CHUNK_SIZE = 5000

export class ProjectionWriteError extends Schema.TaggedError<ProjectionWriteError>()(
  "ProjectionWriteError",
  {
    path: Schema.String,
    reason: Schema.Literals(["unwritable", "disk-full", "not-a-directory", "not-a-projection"]),
    detail: Schema.String
  }
) {
  override get message(): string {
    return `projection failed at ${this.path}: ${this.reason} (${this.detail})`
  }
}

export { ProjectionWriteError as ProjectionFailure }

export type Collisions = {
  readonly unique: ReadonlyArray<LinkSpec>
  readonly failed: ReadonlyArray<FailedSpec>
}

const groupByName = (specs: ReadonlyArray<LinkSpec>): Map<string, Array<LinkSpec>> =>
  specs.reduce((groups, spec) => {
    const existing = groups.get(spec.name)
    if (existing === undefined) groups.set(spec.name, [spec])
    else existing.push(spec)
    return groups
  }, new Map<string, Array<LinkSpec>>())

const collisionDetail = (name: string, shas: ReadonlySet<string>): string =>
  `${shas.size} different blobs render to "${name}": ${Array.from(shas).toSorted().join(", ")}`

export const partitionCollisions = (specs: ReadonlyArray<LinkSpec>): Collisions => {
  const groups = Array.from(groupByName(specs), ([name, group]) => ({
    name,
    group,
    shas: new Set(group.map((spec) => spec.sha1))
  }))

  return {
    unique: groups.filter(({ shas }) => shas.size === 1).map(({ group }) => group[0]!),
    failed: groups
      .filter(({ shas }) => shas.size > 1)
      .flatMap(({ group, name, shas }) =>
        group.map((spec) => ({
          spec,
          reason: "name-collision" as const,
          detail: collisionDetail(name, shas)
        }))
      )
  }
}

export const chunk = <A>(
  items: ReadonlyArray<A>,
  size: number
): ReadonlyArray<ReadonlyArray<A>> =>
  items.length === 0
    ? []
    : Array.from(
      { length: Math.ceil(items.length / size) },
      (_, batch) => items.slice(batch * size, batch * size + size)
    )

export class ProjectionWriter extends Context.Service<ProjectionWriter, {
  readonly project: (
    path: AbsolutePath,
    specs: ReadonlyArray<LinkSpec>
  ) => Effect.Effect<ProjectionReport, ProjectionWriteError>
  readonly reconcile: (
    path: AbsolutePath,
    desired: ReadonlyArray<LinkSpec>
  ) => Effect.Effect<ProjectionReport, ProjectionWriteError>
}>()("targets/ProjectionWriter") {}
