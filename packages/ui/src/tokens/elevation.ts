/**
 * Elevation (shadow) tokens.
 *
 * Maps to Mantine's theme.shadows override.
 */
export const elevation = {
  none: "none",
  sm: "0 1px 3px rgba(0, 0, 0, 0.3)",
  md: "0 4px 6px rgba(0, 0, 0, 0.3)",
  lg: "0 10px 15px rgba(0, 0, 0, 0.3)",
  xl: "0 20px 25px rgba(0, 0, 0, 0.3)"
} as const

export type ElevationToken = keyof typeof elevation
