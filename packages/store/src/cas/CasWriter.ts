import { AbsolutePath, Sha1 } from "@romserve/kernel"
import { Context, Data, Effect, Layer } from "effect"
import { createHash, randomBytes } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { Transform } from "node:stream"
import { pipeline } from "node:stream/promises"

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
  static layer(config: { readonly storeRoot: AbsolutePath }): Layer.Layer<CasWriter> {
    return Layer.succeed(CasWriter, make(config))
  }
}

const make = ({ storeRoot }: { readonly storeRoot: AbsolutePath }): CasWriter["Service"] => {
  const write = ({ source, expectedSha1 }: CasWriteInput) => {
    const shardDir = AbsolutePath.make(path.join(storeRoot, expectedSha1.slice(0, 2)))
    const target = AbsolutePath.make(path.join(shardDir, expectedSha1))

    return Effect.gen(function*() {
      const alreadyExists = yield* Effect.promise(() =>
        fs.access(target).then(
          () => true,
          () => false
        )
      )
      if (alreadyExists) {
        return { _tag: "Skipped" as const, path: target }
      }

      yield* Effect.tryPromise({
        try: () => fs.mkdir(shardDir, { recursive: true }),
        catch: (cause) => new CasIoError({ path: shardDir, op: "mkdir", cause })
      })

      const tempPath = AbsolutePath.make(path.join(
        shardDir,
        `${expectedSha1}.tmp.${process.pid}.${randomBytes(8).toString("hex")}`
      ))

      const unlinkTemp = Effect.promise(() => fs.unlink(tempPath).catch(() => undefined))

      const actual = yield* Effect.tryPromise({
        try: () => copyAndHash(source, tempPath).then(Sha1.make),
        catch: (cause) => new CasIoError({ path: source, op: "copy", cause })
      }).pipe(Effect.tapError(() => unlinkTemp))

      if (actual !== expectedSha1) {
        yield* unlinkTemp
        return yield* Effect.fail(
          new CasVerifyError({ expected: expectedSha1, actual, source })
        )
      }

      yield* Effect.tryPromise({
        try: () => fs.rename(tempPath, target),
        catch: (cause) => new CasIoError({ path: target, op: "rename", cause })
      }).pipe(Effect.tapError(() => unlinkTemp))

      return { _tag: "Written" as const, path: target }
    })
  }

  const writeAll: CasWriter["Service"]["writeAll"] = (items) =>
    Effect.forEach(
      items,
      (item) => write({ source: item.sourcePath, expectedSha1: item.sha1 }),
      { concurrency: 4 }
    )

  return {
    write: (input) =>
      write(input).pipe(
        Effect.tap((result) => Effect.annotateCurrentSpan("cas.outcome", result._tag)),
        Effect.annotateSpans("cas.sha1", input.expectedSha1),
        Effect.withSpan("core/CasWriter.write")
      ),
    writeAll: (items) =>
      writeAll(items).pipe(
        Effect.tap(() => Effect.annotateCurrentSpan("cas.count", items.length)),
        Effect.withSpan("core/CasWriter.writeAll")
      )
  }
}

const copyAndHash = async (source: string, tempPath: string): Promise<string> => {
  const hash = createHash("sha1")
  const tap = new Transform({
    transform(chunk, _encoding, done) {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer)
      hash.update(buf)
      done(null, buf)
    }
  })

  await pipeline(createReadStream(source), tap, createWriteStream(tempPath))
  return hash.digest("hex")
}
