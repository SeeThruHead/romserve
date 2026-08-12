import { argument, dag, Directory, func, object } from "@dagger.io/dagger"

/**
 * Node base with Bun installed on top, because the repo needs both:
 * @effect/sql-sqlite-bun imports `bun:sqlite` so the tests run under Bun, while
 * pnpm 11 needs `node:sqlite`, which Bun does not provide.
 */
const BASE = "node:24-trixie-slim"

const MOON_VERSION = "2.1.4"

/**
 * Host state that must never reach the container.
 *
 * A local run has to be the same run as CI, or it is worth nothing. These are
 * the things that exist on a developer's machine and not on a fresh checkout —
 * most damagingly moon's cache, which the container believed: every task
 * reported as already passed and the suite did not run.
 */
const HOST_ONLY = [
  "node_modules",
  "**/node_modules",
  ".moon/cache",
  "dagger/sdk",
  "**/dist",
  "**/.turbo",
  ".DS_Store"
]

@object()
export class RomserveCi {
  /** Install deps once, with the pnpm store and moon cache mounted. */
  private workspace(source: Directory) {
    return dag.container().from(BASE)
      // pnpm refuses to purge a stale modules dir without a TTY, and a host
      // checkout carries one in.
      .withEnvVariable("CI", "true")
      .withMountedCache("/root/.local/share/pnpm/store", dag.cacheVolume("pnpm-store"))
      .withMountedDirectory("/repo", source)
      .withWorkdir("/repo")
      .withExec([
        "sh",
        "-c",
        "apt-get update -qq && apt-get install -y -qq curl unzip xz-utils git rsync mame-tools >/dev/null"
      ])
      .withExec(["sh", "-c", "curl -fsSL https://bun.sh/install | bash >/dev/null"])
      // moon is installed on the developer's machine, not a dependency, so CI
      // has to bring its own — pinned to the version the repo is driven with.
      .withExec([
        "sh",
        "-c",
        `curl -fsSL https://moonrepo.dev/install/moon.sh | bash -s -- ${MOON_VERSION} >/dev/null`
      ])
      .withEnvVariable("PATH", "/root/.bun/bin:/root/.moon/bin:$PATH", { expand: true })
      // pnpm is pinned to packageManager so CI and the laptop resolve the
      // lockfile identically — pnpm 10 rejects a lockfile pnpm 11 wrote.
      .withExec(["sh", "-c", "corepack enable && pnpm install --frozen-lockfile"])
      // packages/ui runs its tests in a real browser.
      .withMountedCache("/root/.cache/ms-playwright", dag.cacheVolume("playwright"))
      .withExec([
        "sh",
        "-c",
        "pnpm --filter @romserve/ui exec playwright install --with-deps chromium"
      ])
  }

  /** Types, lint and formatting. */
  @func()
  async check(@argument({ ignore: HOST_ONLY }) source: Directory): Promise<string> {
    return this.workspace(source)
      .withExec([
        "sh",
        "-c",
        "pnpm run typecheck && pnpm exec oxlint packages apps && pnpm exec eslint . && pnpm run format:check"
      ])
      .stdout()
  }

  /** The whole suite, across every package. */
  @func()
  async test(@argument({ ignore: HOST_ONLY }) source: Directory): Promise<string> {
    return this.workspace(source)
      .withExec(["sh", "-c", "moon run :test"])
      .stdout()
  }
}
