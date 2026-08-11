import { Schema } from "effect"

export const EventType = Schema.String
  .check(Schema.isPattern(/^[A-Z][A-Za-z0-9]+$/))
  .pipe(Schema.brand("EventType"))
export type EventType = typeof EventType.Type

export const EpochMillis = Schema.Number
  .check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
  .pipe(Schema.brand("EpochMillis"))
export type EpochMillis = typeof EpochMillis.Type

export const DomainEvent = Schema.Struct({
  type: EventType,
  timestamp: EpochMillis
})
export type DomainEvent = typeof DomainEvent.Type
