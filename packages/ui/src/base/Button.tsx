import { Button as MantineButton, type ButtonProps } from "@mantine/core"

export type { ButtonProps }

export const Button = (props: ButtonProps & { onClick?: () => void }) => {
  return <MantineButton {...props} />
}
