import { Schema } from "effect"
import { ENV } from "varlock"

export const ServerConfig = Schema.Struct({
  host: Schema.String.pipe(Schema.check(Schema.isMinLength(1))),
  port: Schema.Number.pipe(
    Schema.check(Schema.isInt()),
    Schema.check(Schema.isGreaterThanOrEqualTo(0)),
    Schema.check(Schema.isLessThanOrEqualTo(65535))
  ),
  databasePath: Schema.String.pipe(Schema.check(Schema.isMinLength(1))),
  contentDir: Schema.String.pipe(Schema.check(Schema.isMinLength(1))),
  watchDir: Schema.String.pipe(Schema.check(Schema.isMinLength(1))),
  watchStabilityCheckMs: Schema.Number.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  watchDebounceMs: Schema.Number.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)))
})
export type ServerConfig = typeof ServerConfig.Type
export const configFrom = (
  values: {
    readonly HOST: string
    readonly PORT: number
    readonly DATABASE_PATH: string
    readonly CONTENT_DIR: string
    readonly WATCH_DIR: string
    readonly WATCH_STABILITY_CHECK_MS: number
    readonly WATCH_DEBOUNCE_MS: number
  }
): ServerConfig =>
  Schema.decodeUnknownSync(ServerConfig)({
    host: values.HOST,
    port: values.PORT,
    databasePath: values.DATABASE_PATH,
    contentDir: values.CONTENT_DIR,
    watchDir: values.WATCH_DIR,
    watchStabilityCheckMs: values.WATCH_STABILITY_CHECK_MS,
    watchDebounceMs: values.WATCH_DEBOUNCE_MS
  })
export const configFromEnv = (): ServerConfig =>
  configFrom(
    ENV as unknown as {
      HOST: string
      PORT: number
      DATABASE_PATH: string
      CONTENT_DIR: string
      WATCH_DIR: string
      WATCH_STABILITY_CHECK_MS: number
      WATCH_DEBOUNCE_MS: number
    }
  )
