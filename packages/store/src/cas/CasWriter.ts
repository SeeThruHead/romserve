import { Context, Data, Effect, Layer } from "effect"
import { Files } from "../Files.ts"
import { Hasher } from "../hasher/hasher.ts"
import { AbsolutePath } from "../values.ts"
import type { Sha1 } from "../values.ts"

export class CasVerifyError extends Data.TaggedError("CasVerifyError")<{
  readonly expected: Sha1
  readonly actual: Sha1
  readonly source: AbsolutePath
}> {}

export type CasOperation = "mkdir" | "rename" | "copy" | "unlink" | "stat"

export class CasIoError extends Data.TaggedError("CasIoError")<{
  readonly path: AbsolutePath
  readonly op: CasOperation
  readonly cause: unknown
}> {}

export type CasWriteInput = {
  readonly source: AbsolutePath
  readonly expectedSha1: Sha1
}

export type CasWriteResult =
  | { readonly _tag: "Written"; readonly path: AbsolutePath }
  | { readonly _tag: "Skipped"; readonly path: AbsolutePath }

export type CasWriteItem = {
  readonly sourcePath: AbsolutePath
  readonly sha1: Sha1
}

export class CasWriter extends Context.Service<CasWriter, {
  readonly write: (
    input: CasWriteInput
  ) => Effect.Effect<CasWriteResult, CasVerifyError | CasIoError>
  readonly writeAll: (
    items: ReadonlyArray<CasWriteItem>
  ) => Effect.Effect<ReadonlyArray<CasWriteResult>, CasVerifyError | CasIoError>
}>()("core/CasWriter") {
  static layer(
    config: { readonly storeRoot: AbsolutePath }
  ): Layer.Layer<CasWriter, never, Files | Hasher> {
    return Layer.effect(CasWriter)(make(config))
  }
}

const make = ({ storeRoot }: { readonly storeRoot: AbsolutePath }) =>
  Effect.gen(function*() {
    const files = yield* Files
    const hasher = yield* Hasher

    const blobPath = (sha1: Sha1): AbsolutePath =>
      AbsolutePath.make(`${storeRoot.replace(/\/+$/, "")}/${sha1.slice(0, 2)}/${sha1}`)

    /**
     * Copy, then verify what landed, then move into place. The hash is taken
     * from the copy rather than the source, so a file that changes underneath
     * us is caught rather than trusted.
     */
    const write = ({ expectedSha1, source }: CasWriteInput) =>
      Effect.gen(function*() {
        const target = blobPath(expectedSha1)

        if (
          yield* files.exists(target).pipe(
            Effect.mapError((cause) => new CasIoError({ path: target, op: "mkdir", cause }))
          )
        ) {
          return { _tag: "Skipped" as const, path: target }
        }

        const scratch = yield* files.scratchDirectory.pipe(
          Effect.mapError((cause) => new CasIoError({ path: target, op: "mkdir", cause }))
        )
        const staged = AbsolutePath.make(`${scratch}/${expectedSha1}`)
        const discard = files.remove(scratch).pipe(Effect.ignore)

        yield* files.copy(source, staged).pipe(
          Effect.mapError((cause) => new CasIoError({ path: source, op: "copy", cause })),
          Effect.tapError(() => discard)
        )

        const actual = yield* hasher.hashFile(staged).pipe(
          Effect.map((hashes) => hashes.sha1),
          Effect.mapError((cause) => new CasIoError({ path: staged, op: "copy", cause })),
          Effect.tapError(() => discard)
        )

        if (actual !== expectedSha1) {
          yield* discard
          return yield* Effect.fail(
            new CasVerifyError({ expected: expectedSha1, actual, source })
          )
        }

        yield* files.writeAtomic(target, staged).pipe(
          Effect.mapError((cause) => new CasIoError({ path: target, op: "rename", cause })),
          Effect.tapError(() => discard)
        )
        yield* discard

        return { _tag: "Written" as const, path: target }
      })

    return {
      write: (input: CasWriteInput) =>
        write(input).pipe(
          Effect.tap((result) => Effect.annotateCurrentSpan("cas.outcome", result._tag)),
          Effect.annotateSpans("cas.sha1", input.expectedSha1),
          Effect.withSpan("store/CasWriter.write")
        ),
      writeAll: (items: ReadonlyArray<CasWriteItem>) =>
        Effect.forEach(
          items,
          (item) => write({ source: item.sourcePath, expectedSha1: item.sha1 }),
          { concurrency: 4 }
        ).pipe(
          Effect.tap(() => Effect.annotateCurrentSpan("cas.count", items.length)),
          Effect.withSpan("store/CasWriter.writeAll")
        )
    }
  })
