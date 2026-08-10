import { Context, Data, Effect, Layer, Schema } from "effect"
import { createHash, randomBytes } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { pipeline } from "node:stream/promises"

export const Sha1 = Schema.String
  .check(Schema.isPattern(/^[a-f0-9]{40}$/))
  .pipe(Schema.brand("Sha1"))
export type Sha1 = typeof Sha1.Type

export class CasVerifyError extends Data.TaggedError("CasVerifyError")<{
  readonly expected: string
  readonly actual: string
  readonly source: string
}> {}

export class CasIoError extends Data.TaggedError("CasIoError")<{
  readonly path: string
  readonly op: string
  readonly cause: unknown
}> {}

export type CasWriteInput = {
  readonly source: string
  readonly expectedSha1: Sha1
}

export type CasWriteResult = {
  readonly path: string
  readonly skipped: boolean
}

export type CasWriteItem = {
  readonly sourcePath: string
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
  static layer(config: { readonly storeRoot: string }): Layer.Layer<CasWriter> {
    return Layer.succeed(CasWriter, make(config))
  }
}

const make = ({ storeRoot }: { readonly storeRoot: string }): CasWriter["Service"] => {
  const write = ({ source, expectedSha1 }: CasWriteInput) => {
    const shardDir = path.join(storeRoot, expectedSha1.slice(0, 2))
    const target = path.join(shardDir, expectedSha1)

    return Effect.gen(function*() {
      const alreadyExists = yield* Effect.promise(() =>
        fs.access(target).then(
          () => true,
          () => false
        )
      )
      if (alreadyExists) {
        return { path: target, skipped: true }
      }

      yield* Effect.tryPromise({
        try: () => fs.mkdir(shardDir, { recursive: true }),
        catch: (cause) => new CasIoError({ path: shardDir, op: "mkdir", cause })
      })

      const tempPath = path.join(
        shardDir,
        `${expectedSha1}.tmp.${process.pid}.${randomBytes(8).toString("hex")}`
      )

      const unlinkTemp = Effect.promise(() => fs.unlink(tempPath).catch(() => undefined))

      const actual = yield* Effect.tryPromise({
        try: () => copyAndHash(source, tempPath),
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

      return { path: target, skipped: false }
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
        Effect.tap((result) => Effect.annotateCurrentSpan("cas.skipped", result.skipped)),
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
  const read = createReadStream(source)
  const write = createWriteStream(tempPath)
  await pipeline(
    read,
    async function*(chunks) {
      for await (const chunk of chunks) {
        const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer)
        hash.update(buf)
        yield buf
      }
    },
    write
  )
  return hash.digest("hex")
}
