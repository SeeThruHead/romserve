import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

const [moduleName, ...nameParts] = Bun.argv.slice(2)
const name = nameParts.join(" ").trim()
const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

if (moduleName === undefined || name.length === 0 || !validName.test(name)) {
  process.stderr.write("Usage: pnpm migration:new <module> <kebab-case-name>\n")
  process.exit(1)
}

const timestamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14)
const id = `${timestamp}_${name.replaceAll("-", "_")}`
const variable = `${
  name.replaceAll(/(^|-)([a-z])/g, (_, _dash, letter: string) => letter.toUpperCase())
}Migration`
const directory = join("packages", moduleName, "src", "sql", "migrations")
const migrationPath = join(directory, `${id}.ts`)
const indexPath = join(directory, "index.ts")
const source =
  `import { Effect } from "effect"\nimport * as Client from "effect/unstable/sql/SqlClient"\n\nexport default Effect.gen(function*() {\n  const sql = yield* Client.SqlClient\n  yield* sql\`-- ${id}\`\n})\n`

await mkdir(directory, { recursive: true })
await writeFile(migrationPath, source, { flag: "wx" })

const index = await readFile(indexPath, "utf8")
const importLine = `import ${variable} from "./${id}.ts"`
const updated = `${index.replace(/^(?=export const migrations)/m, `${importLine}\n`)}\n`
const registered = updated.replace(/\n\} as const/, `,\n  "${id}": ${variable}\n} as const`)
await writeFile(indexPath, registered)
process.stdout.write(`${migrationPath}\n`)
