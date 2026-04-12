/**
 * Border radius tokens (in px).
 *
 * Maps to Mantine's theme.radius override.
 */
export const radius = {
  xs: 2,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  round: 9999
} as const

export type RadiusToken = keyof typeof radius
