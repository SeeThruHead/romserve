/**
 * Border tokens.
 */
export const borders = {
  none: "none",
  subtle: "1px solid rgba(255, 255, 255, 0.06)",
  default: "1px solid rgba(255, 255, 255, 0.12)",
  strong: "1px solid rgba(255, 255, 255, 0.24)"
} as const

export type BorderToken = keyof typeof borders
