/**
 * Animation / transition tokens.
 */
export const durations = {
  instant: "0ms",
  fast: "100ms",
  normal: "200ms",
  slow: "400ms"
} as const

export const easings = {
  default: "cubic-bezier(0.4, 0, 0.2, 1)",
  in: "cubic-bezier(0.4, 0, 1, 1)",
  out: "cubic-bezier(0, 0, 0.2, 1)",
  bounce: "cubic-bezier(0.34, 1.56, 0.64, 1)"
} as const

export type DurationToken = keyof typeof durations
export type EasingToken = keyof typeof easings
