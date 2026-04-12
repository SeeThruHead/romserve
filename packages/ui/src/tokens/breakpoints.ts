/**
 * Responsive breakpoint tokens (in px).
 *
 * Mobile-first: styles apply at this width and above.
 * Maps to Mantine's theme.breakpoints override.
 */
export const breakpoints = {
  xs: 480,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  xxl: 1536
} as const

export type BreakpointToken = keyof typeof breakpoints
