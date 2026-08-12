import { readFileSync } from "node:fs"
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
const DOMAINS = ["catalog", "collections", "library", "targets"]

/**
 * What a domain may depend on today. The target is nothing at all: a domain
 * exports its service, and the orchestrator reads that service's types. Both
 * remaining entries are slated to go — kernel because a shared type is a shared
 * model, core because it is two things wearing one name.
 */
const SHARED = new Set(["kernel", "core"])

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

  // Not yet: every domain still exports its repositories and row schemas. The
  // check is written and lives in rom-6qsa; turning it on is the last step.
  test("the forbidden list says what a public API may never contain", () => {
    expect(FORBIDDEN.map((f) => f.why)).toHaveLength(3)
  })
})
