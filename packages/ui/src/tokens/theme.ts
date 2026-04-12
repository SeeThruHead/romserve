/**
 * Mantine theme built from design tokens.
 *
 * This is the single place where tokens become CSS variables.
 * Mantine generates vars like --mantine-spacing-md, --mantine-color-primary, etc.
 * Components consume these via Mantine's style system — never raw token values.
 */
import { createTheme } from "@mantine/core"
import { breakpoints } from "./breakpoints.ts"
import { colors } from "./colors.ts"
import { elevation } from "./elevation.ts"
import { radius } from "./radius.ts"
import { spacing } from "./spacing.ts"
import { fonts, fontSizes } from "./typography.ts"

export const theme = createTheme({
  primaryColor: "romserve",
  colors: {
    romserve: [
      colors.primaryLight, // 0 - lightest
      colors.primaryLight, // 1
      colors.primaryLight, // 2
      colors.primaryLight, // 3
      colors.primary, // 4
      colors.primary, // 5
      colors.primary, // 6 - default shade
      colors.primaryDark, // 7
      colors.primaryDark, // 8
      colors.primaryDark // 9 - darkest
    ]
  },
  fontFamily: fonts.body,
  fontFamilyMonospace: fonts.mono,
  headings: {
    fontFamily: fonts.heading
  },
  fontSizes: {
    xs: `${fontSizes.xs}px`,
    sm: `${fontSizes.sm}px`,
    md: `${fontSizes.md}px`,
    lg: `${fontSizes.lg}px`,
    xl: `${fontSizes.xl}px`
  },
  spacing: {
    xs: `${spacing.xs}px`,
    sm: `${spacing.sm}px`,
    md: `${spacing.md}px`,
    lg: `${spacing.lg}px`,
    xl: `${spacing.xl}px`
  },
  radius: {
    xs: `${radius.xs}px`,
    sm: `${radius.sm}px`,
    md: `${radius.md}px`,
    lg: `${radius.lg}px`,
    xl: `${radius.xl}px`
  },
  shadows: {
    xs: elevation.sm,
    sm: elevation.sm,
    md: elevation.md,
    lg: elevation.lg,
    xl: elevation.xl
  },
  breakpoints: {
    xs: `${breakpoints.xs}px`,
    sm: `${breakpoints.sm}px`,
    md: `${breakpoints.md}px`,
    lg: `${breakpoints.lg}px`,
    xl: `${breakpoints.xl}px`
  },
  defaultRadius: "md"
})
