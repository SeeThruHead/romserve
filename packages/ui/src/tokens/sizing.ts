/**
 * Component sizing tokens.
 *
 * Standard sizes for interactive elements (buttons, inputs, etc.)
 */
export const sizing = {
  xs: 28,
  sm: 32,
  md: 40,
  lg: 48,
  xl: 56
} as const

/** Standard icon sizes */
export const iconSizes = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32
} as const

export type SizingToken = keyof typeof sizing
