import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { Button } from "./Button.tsx"

const meta: Meta<typeof Button> = {
  component: Button,
  title: "base/Button"
}

export default meta

type Story = StoryObj<typeof Button>

export const Primary: Story = {
  args: { children: "Click me" },
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Click me" })
    await expect(button).toBeInTheDocument()
  }
}
