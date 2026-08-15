import { Cause, Effect, Exit, Layer, Stream } from "effect"
import { randomBytes } from "node:crypto"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import { FileError, Files } from "../Files.ts"
import { HasherLive } from "../hasher/hasher.ts"
import { AbsolutePath, ByteSize } from "../values.ts"
import type { Sha1 } from "../values.ts"
import { CasIoError, CasVerifyError, CasWriter } from "./CasWriter.ts"

const helloSha1 = "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d" as Sha1

let tmpRoot: string
let storeRoot: string
let sourceDir: string

beforeEach(async () => {
  tmpRoot = await fs.mkdtemp(
    path.join(os.tmpdir(), `cas-writer-${randomBytes(4).toString("hex")}-`)
  )
  storeRoot = path.join(tmpRoot, "store")
  sourceDir = path.join(tmpRoot, "src")
  await fs.mkdir(sourceDir, { recursive: true })
})

afterEach(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true })
})

const writeSourceFile = async (name: string, bytes: string | Uint8Array): Promise<string> => {
  const p = path.join(sourceDir, name)
  await fs.writeFile(p, bytes)
  return p
}

/**
 * This test writes real files, so it plays the shell and supplies a real
 * filesystem. The store itself still knows nothing about one.
 */
const NodeLikeFiles: Layer.Layer<Files> = Layer.succeed(Files)({
  read: (p) =>
    Stream.fromEffect(Effect.promise(() => fs.readFile(p).then((b) => new Uint8Array(b)))),
  readAll: (p) =>
    Effect.tryPromise({
      try: async () => new Uint8Array(await fs.readFile(p)),
      catch: (cause) => new FileError({ path: p, reason: "not-found", detail: String(cause) })
    }),
  write: (p, bytes) => Effect.promise(() => fs.writeFile(p, bytes)),
  writeAtomic: (to, from) =>
    Effect.tryPromise({
      try: async () => {
        await fs.mkdir(path.dirname(to), { recursive: true })
        await fs.rename(from, to)
      },
      catch: (cause) => new FileError({ path: to, reason: "unwritable", detail: String(cause) })
    }),
  copy: (from, to) =>
    Effect.tryPromise({
      try: async () => {
        await fs.mkdir(path.dirname(to), { recursive: true })
        await fs.copyFile(from, to)
      },
      catch: (cause) => new FileError({ path: from, reason: "not-found", detail: String(cause) })
    }),
  exists: (p) => Effect.promise(() => fs.access(p).then(() => true, () => false)),
  ensureDirectory: (p) => Effect.promise(() => fs.mkdir(p, { recursive: true }).then(() => {})),
  remove: (p) => Effect.promise(() => fs.rm(p, { recursive: true, force: true })),
  sizeOf: (p) => Effect.promise(async () => ByteSize.make((await fs.stat(p)).size)),
  scratchDirectory: Effect.promise(() =>
    fs.mkdtemp(path.join(os.tmpdir(), "cas-test-")) as Promise<AbsolutePath>
  )
})

const runWriter = <A, E>(
  effect: Effect.Effect<A, E, CasWriter>
): Promise<Exit.Exit<A, E>> =>
  Effect.runPromiseExit(
    effect.pipe(
      Effect.provide(
        CasWriter.layer({ storeRoot: AbsolutePath.make(storeRoot) }).pipe(
          Layer.provide(
            Layer.mergeAll(NodeLikeFiles, HasherLive.pipe(Layer.provide(NodeLikeFiles)))
          )
        )
      )
    )
  )

const firstFailure = <A, E>(exit: Exit.Exit<A, E>): E | undefined => {
  if (Exit.isSuccess(exit)) return undefined
  const fail = exit.cause.reasons.find(Cause.isFailReason)
  return fail?.error as E | undefined
}

describe("CasWriter", () => {
  test("writes blob to sharded path with matching sha1", async () => {
    const src = await writeSourceFile("hello.bin", "hello")
    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        return yield* w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 })
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    if (Exit.isSuccess(exit)) {
      const expectedPath = path.join(storeRoot, "aa", helloSha1)
      expect(exit.value).toEqual({ _tag: "Written", path: AbsolutePath.make(expectedPath) })
      const bytes = await fs.readFile(expectedPath)
      expect(bytes.toString()).toBe("hello")
    }
  })

  test("is idempotent — a second write with the same sha1 is Skipped", async () => {
    const src = await writeSourceFile("hello.bin", "hello")
    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        yield* w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 })
        return yield* w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 })
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    if (Exit.isSuccess(exit)) {
      expect(exit.value._tag).toBe("Skipped")
      expect(exit.value.path).toBe(path.join(storeRoot, "aa", helloSha1))
    }
  })

  test("mismatched sha1 fails with CasVerifyError and leaves no target or temp files", async () => {
    const src = await writeSourceFile("hello.bin", "hello")
    const wrongSha1 = "0".repeat(40) as Sha1

    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        return yield* w.write({ source: AbsolutePath.make(src), expectedSha1: wrongSha1 })
      })
    )

    expect(Exit.isFailure(exit)).toBe(true)
    const error = firstFailure(exit)
    expect(error).toBeInstanceOf(CasVerifyError)
    if (error instanceof CasVerifyError) {
      expect(error.expected).toBe(wrongSha1)
      expect(error.actual).toBe(helloSha1)
    }

    const target = path.join(storeRoot, "00", wrongSha1)
    await expect(fs.access(target)).rejects.toThrow()
    const shardEntries = await fs.readdir(path.join(storeRoot, "00")).catch(() =>
      [] as Array<string>
    )
    expect(shardEntries).toEqual([])
  })

  test("two concurrent writes for the same sha1 both succeed with exactly one file present", async () => {
    const src = await writeSourceFile("hello.bin", "hello")

    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        return yield* Effect.all(
          [
            w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 }),
            w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 })
          ],
          { concurrency: 2 }
        )
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    const entries = await fs.readdir(path.join(storeRoot, "aa"))
    expect(entries).toEqual([helloSha1])
  })

  test("missing source file fails with CasIoError, nothing created", async () => {
    const missing = path.join(sourceDir, "does-not-exist")
    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        return yield* w.write({ source: AbsolutePath.make(missing), expectedSha1: helloSha1 })
      })
    )

    expect(Exit.isFailure(exit)).toBe(true)
    const error = firstFailure(exit)
    expect(error).toBeInstanceOf(CasIoError)

    const target = path.join(storeRoot, "aa", helloSha1)
    await expect(fs.access(target)).rejects.toThrow()
    const shardEntries = await fs.readdir(path.join(storeRoot, "aa")).catch(() =>
      [] as Array<string>
    )
    expect(shardEntries).toEqual([])
  })

  test("creates shard dir when absent", async () => {
    const src = await writeSourceFile("hello.bin", "hello")
    await expect(fs.access(storeRoot)).rejects.toThrow()

    const exit = await runWriter(
      Effect.gen(function*() {
        const w = yield* CasWriter
        return yield* w.write({ source: AbsolutePath.make(src), expectedSha1: helloSha1 })
      })
    )

    expect(Exit.isSuccess(exit)).toBe(true)
    const stat = await fs.stat(path.join(storeRoot, "aa"))
    expect(stat.isDirectory()).toBe(true)
  })
})
