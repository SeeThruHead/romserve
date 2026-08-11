import type { AbsolutePath } from "@romserve/kernel"
import { ByteSize, Count } from "@romserve/kernel"
import { Duration, Effect, Layer, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import type { RsyncFailureReason, RsyncOptions, RsyncReport } from "./Rsync.ts"
import { Rsync, RsyncFailure } from "./Rsync.ts"

const withTrailingSlash = (path: AbsolutePath): string => path.endsWith("/") ? path : `${path}/`

const argumentsFor = (options: RsyncOptions): ReadonlyArray<string> => [
  "-a",
  ...(options.followSymlinks ? ["-L"] : []),
  ...(options.deleteExtraneous ? ["--delete"] : []),
  ...(options.dryRun ? ["--dry-run"] : []),
  // Excluded names are protected from --delete too, which is the point: the
  // marker lives in the destination and must survive a prune.
  ...options.exclude.map((name) => `--exclude=${name}`),
  `--modify-window=${Math.round(Duration.toSeconds(options.modifyWindow))}`,
  // stats2 reports created, deleted, transferred and bytes as four numbers.
  // --itemize-changes would answer the same question with a line per entry —
  // 200k lines to re-derive totals rsync has already counted.
  "--info=stats2",
  withTrailingSlash(options.source),
  withTrailingSlash(options.destination)
]

const failureReasons: Readonly<Record<number, RsyncFailureReason>> = {
  1: "usage",
  11: "file-io",
  23: "partial-transfer",
  24: "vanished-source-files"
}

const numberAfter = (label: string, output: string): number | null => {
  const found = new RegExp(`^${label}: ([0-9,]+)`, "m").exec(output)
  return found === null ? null : Number(found[1]!.replaceAll(",", ""))
}

const parseReport = (output: string, stderr: string): Effect.Effect<RsyncReport, RsyncFailure> => {
  const created = numberAfter("Number of created files", output)
  const deleted = numberAfter("Number of deleted files", output)
  const transferred = numberAfter("Number of regular files transferred", output)
  const bytesSent = numberAfter("Total bytes sent", output)

  return created === null || deleted === null || transferred === null || bytesSent === null
    ? Effect.fail(
      new RsyncFailure({
        reason: "unsupported-rsync",
        exitCode: 0,
        stderr: `rsync succeeded but did not report --info=stats2 totals; output was: ${
          output.trim() || stderr.trim()
        }`
      })
    )
    : Effect.succeed({
      created: Count.make(created),
      deleted: Count.make(deleted),
      transferred: Count.make(transferred),
      bytesSent: ByteSize.make(bytesSent)
    })
}

const collect = <E>(stream: Stream.Stream<Uint8Array, E>): Effect.Effect<string, E> =>
  Stream.mkString(Stream.decodeText(stream))

export const layer: Layer.Layer<Rsync, never, ChildProcessSpawner.ChildProcessSpawner> = Layer
  .effect(Rsync)(
    Effect.gen(function*() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

      const run = (options: RsyncOptions): Effect.Effect<RsyncReport, RsyncFailure> =>
        Effect.scoped(
          Effect.gen(function*() {
            const handle = yield* spawner.spawn(
              ChildProcess.make("rsync", [...argumentsFor(options)], {
                stdout: "pipe",
                stderr: "pipe"
              })
            )
            const [stdout, stderr] = yield* Effect.all(
              [collect(handle.stdout), collect(handle.stderr)],
              { concurrency: 2 }
            )
            const exitCode = yield* handle.exitCode

            return exitCode === 0
              ? yield* parseReport(stdout, stderr)
              : yield* Effect.fail(
                new RsyncFailure({
                  reason: failureReasons[exitCode] ?? "unknown",
                  exitCode,
                  stderr: stderr.trim()
                })
              )
          })
        ).pipe(
          // The binary being absent arrives as a spawn failure, not an exit code.
          Effect.catchTag("PlatformError", (cause) =>
            Effect.fail(
              new RsyncFailure({
                reason: cause.reason._tag === "NotFound" ? "not-installed" : "unknown",
                exitCode: null,
                stderr: cause.message
              })
            )),
          Effect.withSpan("targets/Rsync.run", {
            attributes: {
              "rsync.source": options.source,
              "rsync.destination": options.destination,
              "rsync.delete": options.deleteExtraneous,
              "rsync.dryRun": options.dryRun
            }
          })
        )

      return { run }
    })
  )
