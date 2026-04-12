import "@mantine/core/styles.css"
import { MantineProvider } from "@mantine/core"
import type { Preview } from "@storybook/react-vite"
import { theme } from "../src/tokens/theme.ts"

const preview: Preview = {
  decorators: [
    (Story) => (
      <MantineProvider theme={theme} defaultColorScheme="dark">
        <Story />
      </MantineProvider>
    )
  ]
}

export default preview
