/**
 * Semantic color tokens.
 *
 * These map to Mantine's theme.colors override.
 * Every color used in the app must come from here — no hex literals elsewhere.
 */
export const colors = {
  // Brand
  primary: "#6C5CE7",
  primaryLight: "#A29BFE",
  primaryDark: "#4834D4",

  // Surfaces
  background: "#1A1A2E",
  surface: "#16213E",
  surfaceElevated: "#0F3460",

  // Text
  textPrimary: "#EAEAEA",
  textSecondary: "#A0A0B0",
  textMuted: "#6C6C80",

  // Status
  success: "#00B894",
  warning: "#FDCB6E",
  error: "#E17055",
  info: "#74B9FF",

  // Game-specific
  played: "#00B894",
  unplayed: "#636E72",
  downloading: "#74B9FF",
  queued: "#FDCB6E"
} as const

export type ColorToken = keyof typeof colors
