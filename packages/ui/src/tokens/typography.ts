/**
 * Typography tokens.
 *
 * Font families, sizes, weights, and line heights.
 */
export const fonts = {
  body: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  heading: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'JetBrains Mono', 'Fira Code', monospace"
} as const

export const fontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  xxxl: 32
} as const

export const fontWeights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700
} as const

export const lineHeights = {
  tight: 1.2,
  normal: 1.5,
  relaxed: 1.75
} as const

export type FontToken = keyof typeof fonts
export type FontSizeToken = keyof typeof fontSizes
