const result = Bun.spawnSync({
  cmd: ["bun", "x", "--bun", "vitest", "run", "--maxWorkers=2", ...Bun.argv.slice(2)],
  stderr: "inherit",
  stdout: "inherit"
})

process.exit(result.exitCode)
