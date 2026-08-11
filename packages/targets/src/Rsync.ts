import type { AbsolutePath, ByteSize, Count, RelativePath } from "@romserve/kernel"
import { Context, Data } from "effect"
import type { Duration, Effect } from "effect"

export type RsyncOptions = {
  readonly source: AbsolutePath
  readonly destination: AbsolutePath
  /** Remove entries in the destination that are absent from the source. */
  readonly deleteExtraneous: boolean
  /** Copy what a symlink points at rather than the link itself (rsync `-L`). */
  readonly followSymlinks: boolean
  /** mtimes within this window count as unchanged. FAT32 stores them to 2s. */
  readonly modifyWindow: Duration.Duration
  readonly dryRun: boolean
  /** Names left alone in both directions: never copied, never deleted. */
  readonly exclude: ReadonlyArray<RelativePath>
}

export type RsyncReport = {
  readonly created: Count
  readonly deleted: Count
  readonly transferred: Count
  readonly bytesSent: ByteSize
}

export type RsyncFailureReason =
  | "not-installed"
  | "usage"
  | "file-io"
  | "partial-transfer"
  | "vanished-source-files"
  | "unsupported-rsync"
  | "unknown"

export class RsyncFailure extends Data.TaggedError("RsyncFailure")<{
  readonly reason: RsyncFailureReason
  readonly exitCode: number | null
  readonly stderr: string
}> {
  override get message(): string {
    return `rsync failed (${this.reason}${
      this.exitCode === null ? "" : `, exit ${this.exitCode}`
    }): ${this.stderr}`
  }
}

/**
 * A wrapper around the rsync binary. It knows nothing about projections,
 * collections or ROMs — it moves the contents of one directory into another.
 *
 * Directories only, contents to contents. rsync's trailing-slash rule (`src`
 * copies the folder, `src/` copies what is inside it) is the classic way to put
 * a tree one level too deep; this service always appends the slash, so the
 * mistake cannot be made through it.
 */
export class Rsync extends Context.Service<Rsync, {
  readonly run: (options: RsyncOptions) => Effect.Effect<RsyncReport, RsyncFailure>
}>()("targets/Rsync") {}
