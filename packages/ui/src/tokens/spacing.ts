/**
 * Spacing scale (in px).
 *
 * Based on a 4px base unit. Maps to Mantine's theme.spacing override.
 */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64
} as const

export type SpacingToken = keyof typeof spacing
