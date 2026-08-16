import { RomserveRpcs } from "@romserve/rpc"
import { Effect } from "effect"
import { FetchHttpClient } from "effect/unstable/http"
import * as RpcClient from "effect/unstable/rpc/RpcClient"
import * as RpcSerialization from "effect/unstable/rpc/RpcSerialization"

export type ParsedArgs = {
  readonly human: boolean
  readonly url?: string
  readonly token?: string
  readonly endpoint?: string
  readonly options: Readonly<Record<string, string>>
}

export const endpointNames = [
  "importDirectory",
  "importStatus",
  "identify",
  "entries",
  "systems",
  "listUnmatched",
  "proposeMatch",
  "confirmMatch",
  "confirmStandalone",
  "tag",
  "list",
  "get",
  "create",
  "update",
  "resolve",
  "preview",
  "project",
  "reconcile"
] as const

export const endpointGroups: Readonly<Record<string, string>> = {
  importDirectory: "import",
  importStatus: "import",
  identify: "catalog",
  entries: "catalog",
  systems: "catalog",
  listUnmatched: "review",
  proposeMatch: "review",
  confirmMatch: "review",
  confirmStandalone: "review",
  tag: "review",
  list: "collections",
  get: "collections",
  create: "collections",
  update: "collections",
  resolve: "collections",
  preview: "projection",
  project: "projection",
  reconcile: "projection"
}

const optionValue = (args: ReadonlyArray<string>, index: number): readonly [string, number] => {
  const argument = args[index]!
  const equals = argument.indexOf("=")
  if (equals >= 0) return [argument.slice(equals + 1), index]
  const value = args[index + 1]
  return [value ?? "", value === undefined ? index : index + 1]
}

export const parseArgs = (
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>> = Bun.env
): ParsedArgs => {
  const parsed = args.reduce(
    (state, argument, index) => {
      if (index <= state.nextIndex) return state
      if (argument === "--human") return { ...state, human: true, nextIndex: index }
      if (argument === "--url" || argument.startsWith("--url=")) {
        const [value, next] = optionValue(args, index)
        return { ...state, url: value, nextIndex: next }
      }
      if (argument === "--token" || argument.startsWith("--token=")) {
        const [value, next] = optionValue(args, index)
        return { ...state, token: value, nextIndex: next }
      }
      if (argument.startsWith("--")) {
        const name = argument.slice(2).split("=", 1)[0]!
        const [value, next] = optionValue(args, index)
        return { ...state, options: { ...state.options, [name]: value }, nextIndex: next }
      }
      if (state.group === undefined) return { ...state, group: argument, nextIndex: index }
      if (state.endpoint === undefined) return { ...state, endpoint: argument, nextIndex: index }
      return state
    },
    {
      human: false,
      url: undefined as string | undefined,
      token: undefined as string | undefined,
      group: undefined as string | undefined,
      endpoint: undefined as string | undefined,
      options: {} as Record<string, string>,
      nextIndex: -1
    }
  )
  return {
    human: parsed.human,
    url: parsed.url ?? env.ROMSERVE_URL,
    token: parsed.token ?? env.ROMSERVE_TOKEN,
    endpoint: parsed.endpoint,
    options: { ...parsed.options, group: parsed.group ?? "" }
  }
}

const jsonValue = (value: string | undefined): unknown => {
  if (value === undefined) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

const payloadFor = (
  endpoint: string,
  options: Readonly<Record<string, string>>
): Record<string, unknown> => {
  const supplied = jsonValue(options.payload)
  if (supplied !== undefined && typeof supplied === "object" && supplied !== null) {
    return supplied as Record<string, unknown>
  }
  const fields: Record<string, Array<string>> = {
    importDirectory: ["path"],
    importStatus: ["id"],
    identify: ["sha1", "crc32", "md5"],
    proposeMatch: ["sha1", "gameId"],
    confirmMatch: ["sha1", "gameId", "tags"],
    confirmStandalone: ["sha1", "title", "tags"],
    tag: ["sha1", "tags"],
    get: ["id"],
    create: ["collection"],
    update: ["collection"],
    resolve: ["id"],
    preview: ["id"],
    project: ["id"],
    reconcile: ["path", "desired"]
  }
  return Object.fromEntries((fields[endpoint] ?? []).flatMap((field) => {
    const value = options[field]
    if (value === undefined) return []
    return [[field, ["tags", "desired", "collection"].includes(field) ? jsonValue(value) : value]]
  }))
}

export const renderOutput = (value: unknown, human: boolean): string =>
  JSON.stringify(value ?? null, null, human ? 2 : 0)
const errorOutput = (error: unknown): Record<string, unknown> =>
  typeof error === "object" && error !== null && "_tag" in error
    ? error as Record<string, unknown>
    : { _tag: "TransportError", message: error instanceof Error ? error.message : String(error) }

export const runCli = (
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>> = Bun.env
) =>
  Effect.gen(function*() {
    const parsed = parseArgs(args, env)
    if (parsed.url === undefined || parsed.url.length === 0) {
      return {
        code: 2,
        output: { _tag: "MissingServerUrl", message: "Set ROMSERVE_URL or pass --url" }
      }
    }
    if (
      parsed.endpoint === undefined ||
      !endpointNames.includes(parsed.endpoint as typeof endpointNames[number])
    ) {
      return {
        code: 2,
        output: { _tag: "UsageError", message: `Endpoint required: ${endpointNames.join(", ")}` }
      }
    }
    const url = new URL(parsed.url)
    url.pathname = url.pathname.replace(/\/$/, "") + "/rpc"
    const client = yield* RpcClient.make(RomserveRpcs, { flatten: true }).pipe(
      Effect.provide(RpcClient.layerProtocolHttp({ url: url.toString() })),
      Effect.provide(RpcSerialization.layerJsonRpc()),
      Effect.provide(FetchHttpClient.layer)
    )
    const headers = parsed.token === undefined
      ? undefined
      : { authorization: `Bearer ${parsed.token}` }
    return yield* client(
      parsed.endpoint as never,
      payloadFor(parsed.endpoint, parsed.options) as never,
      { headers }
    ).pipe(
      Effect.map((output) => ({ code: 0, output })),
      Effect.catch((error) => Effect.succeed({ code: 1, output: errorOutput(error) }))
    )
  }).pipe(Effect.scoped) as Effect.Effect<
    { readonly code: number; readonly output: unknown },
    never,
    never
  >
