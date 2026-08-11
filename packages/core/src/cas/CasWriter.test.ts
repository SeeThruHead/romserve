import { AbsolutePath } from "@romserve/kernel"
import type { Sha1 } from "@romserve/kernel"
import { Cause, Effect, Exit } from "effect"
import { randomBytes } from "node:crypto"
import * as fs from "node:fs/promises"
import * as os from "node:os"
import * as path from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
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

const runWriter = <A, E>(
  effect: Effect.Effect<A, E, CasWriter>
): Promise<Exit.Exit<A, E>> =>
  Effect.runPromiseExit(
    effect.pipe(Effect.provide(CasWriter.layer({ storeRoot: AbsolutePath.make(storeRoot) })))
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
      expect(exit.value).toEqual({ path: AbsolutePath.make(expectedPath), skipped: false })
      const bytes = await fs.readFile(expectedPath)
      expect(bytes.toString()).toBe("hello")
    }
  })

  test("is idempotent — second write with same sha1 returns skipped: true", async () => {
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
      expect(exit.value.skipped).toBe(true)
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
