import { DatCatalogError as DomainDatCatalogError } from "@romserve/catalog"
import { CollectionNotFound as DomainCollectionNotFound } from "@romserve/collections"
import { ProjectionWriteError as DomainProjectionWriteError } from "@romserve/projection"
import { HasherError as DomainHasherError } from "@romserve/store"
import { Schema } from "effect"
import { describe, expect, test } from "vitest"

import {
  Catalog,
  CollectionNotFound,
  DatCatalogError,
  HasherError,
  Import,
  ImportStatus,
  JobId,
  JobProgress,
  ProjectionWriteError,
  Review,
  RpcError,
  Sha1,
  SystemSlug,
  TagString
} from "./index.ts"

const roundTrip = <A>(schema: Schema.Schema<A>, value: unknown): A =>
  Schema.decodeUnknownSync(schema as any)(JSON.parse(JSON.stringify(value))) as A

describe("RPC contract schemas", () => {
  test("round-trips a request while retaining branded values", () => {
    const identifyPayload = Catalog.requests.get("identify")!.payloadSchema as Schema.Schema<{
      sha1: Sha1
      crc32: string
      md5: string
    }>
    const decoded = roundTrip(identifyPayload, {
      sha1: "a".repeat(40),
      crc32: "b".repeat(8),
      md5: "c".repeat(32)
    }) as { sha1: Sha1 }

    expect(Schema.is(Sha1)(decoded.sha1)).toBe(true)
    expect(Schema.is(SystemSlug)("snes")).toBe(true)
    expect(Schema.is(TagString)("source:no-intro")).toBe(true)
  })

  test("decodes tagged errors as matchable values", () => {
    const catalogError = Schema.decodeUnknownSync(RpcError)({
      _tag: "DatCatalogError",
      reason: "catalog unavailable"
    })
    const hashError = Schema.decodeUnknownSync(RpcError)({
      _tag: "HasherError",
      path: "/roms/game.bin",
      cause: "permission denied"
    })

    expect(catalogError).toBeInstanceOf(DatCatalogError)
    expect(catalogError._tag).toBe("DatCatalogError")
    expect(hashError).toBeInstanceOf(HasherError)
    expect(hashError._tag).toBe("HasherError")
    const projectionError = Schema.decodeUnknownSync(ProjectionWriteError)({
      _tag: "ProjectionWriteError",
      path: "/output",
      reason: "disk-full",
      detail: "no space"
    })
    expect(projectionError).toBeInstanceOf(ProjectionWriteError)
  })

  test("uses the owning domain error declarations on the wire", () => {
    expect(DatCatalogError).toBe(DomainDatCatalogError)
    expect(HasherError).toBe(DomainHasherError)
    expect(ProjectionWriteError).toBe(DomainProjectionWriteError)
    expect(CollectionNotFound).toBe(DomainCollectionNotFound)
  })

  test("models import as a job with pollable progress", () => {
    const job = roundTrip(JobId, "job-123")
    const progress = roundTrip(JobProgress, {
      completed: 12,
      total: 30,
      phase: "hashing"
    })
    const status = roundTrip(ImportStatus, {
      _tag: "Running",
      progress
    })

    expect(job).toBe("job-123")
    expect(status).toEqual({ _tag: "Running", progress })
    expect(Import.requests.has("importDirectory")).toBe(true)
    expect(Import.requests.has("importStatus")).toBe(true)
  })

  test("exposes both review confirmation outcomes", () => {
    expect(Review.requests.has("confirmMatch")).toBe(true)
    expect(Review.requests.has("confirmStandalone")).toBe(true)
  })
})
