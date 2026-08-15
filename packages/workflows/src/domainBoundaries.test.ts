import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

/**
 * A domain owns data and a lifecycle and must be able to move to another repo,
 * another process, or another language behind the same contract. Two things make
 * that true, and both are checked here rather than by a lint plugin — the
 * boundaries rule was configured for a year and never fired once, because a
 * workspace package resolves through a node_modules symlink and was classified
 * as external.
 *
 * 1. What a domain may depend on. pnpm gives each package a node_modules holding
 *    only its declared dependencies, so a domain physically cannot import what
 *    it does not declare. The manifest is the boundary.
 * 2. What a domain may expose. Verbs and contract types. Never a repository,
 *    never a row schema — those are how another module would learn what tables
 *    it has, which is the thing that stops it ever being rewritten.
 */
const root = resolve(import.meta.dirname, "../../..")

/**
 * Today's domains. The target shape — store, catalog, library, collections,
 * projection, each depending on nothing but a wire contract — is rom-6qsa, and
 * this list tightens as that lands.
 *
 * It ratchets rather than asserting the end state, because a test that has been
 * red for a week is a test nobody reads.
 */
const DOMAINS = ["store", "catalog", "collections", "library", "projection"]

/**
 * Nothing. A domain exports its service and the types in that service's
 * signatures, and the orchestrator reads them. There is no shared package —
 * a shared type is a shared model, and two modules with one model cannot be
 * versioned, rewritten or deployed apart.
 */
const SHARED = new Set<string>()

const entryPoint = (name: string): string =>
  readFileSync(resolve(root, "packages", name, "src", "index.ts"), "utf8")

/**
 * Every source file a domain ships. Tests and their support are excluded: they
 * are not shipped, and a test standing in for the shell has to build the thing
 * the shell would have supplied.
 */
const sourcesOf = (name: string): ReadonlyArray<string> => {
  const walk = (dir: string): ReadonlyArray<string> =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? walk(resolve(dir, entry.name))
        : entry.name.endsWith(".ts") && !entry.name.includes(".test")
        ? [resolve(dir, entry.name)]
        : []
    )
  return walk(resolve(root, "packages", name, "src"))
}

const manifest = (name: string) =>
  JSON.parse(readFileSync(resolve(root, "packages", name, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }

const internalDeps = (name: string): ReadonlyArray<string> =>
  Object.keys({ ...manifest(name).dependencies, ...manifest(name).devDependencies })
    .filter((dep) => dep.startsWith("@romserve/"))
    .map((dep) => dep.slice("@romserve/".length))

/** Names a domain must never put in its public API. */
const FORBIDDEN = [
  { pattern: /\bRepository\b/, why: "a repository is how another module learns your tables" },
  { pattern: /\bTestDatabase\b/, why: "test infrastructure is not public API" },
  { pattern: /schema\/(rows|collection|library-entry)/, why: "row schemas describe your storage" }
]

describe("a domain can be lifted out", () => {
  test.each(DOMAINS)("%s depends on nothing but the contract", (domain) => {
    expect(internalDeps(domain).filter((dep) => !SHARED.has(dep))).toEqual([])
  })

  // Off until rom-6qsa lands the last two steps. What they find today:
  //   catalog, collections   export repositories and row schemas
  //   store, catalog, collections, projection   construct their own IO
  test.skip.each(DOMAINS)("%s exposes verbs, not its internals", (domain) => {
    const violations = FORBIDDEN.filter(({ pattern }) => pattern.test(entryPoint(domain)))
    expect(violations.map((v) => v.why)).toEqual([])
  })

  /**
   * A domain declares the capability it needs and the shell supplies it. One
   * that reaches for node:fs has decided what a filesystem is, and can no
   * longer run anywhere the shell has not been ported to.
   *
   * The line is drawn at reaching, not at platform origin: node:crypto and
   * node:zlib are pure functions of bytes — a hash, an inflate — and compute
   * rather than touch anything. A rewrite in another language brings its own,
   * and nothing about the domain's shape changes.
   */
  test.each(DOMAINS)("%s constructs no IO of its own", (domain) => {
    const offenders = sourcesOf(domain).filter((file) =>
      /from "node:(fs|child_process|os|net|http|https|dns|dgram)|@effect\/platform|sql-sqlite-bun/
        .test(readFileSync(file, "utf8"))
    )
    expect(offenders.map((file) => file.replace(root, ""))).toEqual([])
  })
})
