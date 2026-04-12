import { setProjectAnnotations } from "@storybook/react-vite"
import { beforeAll } from "vitest"
import * as previewAnnotations from "./preview.tsx"

const project = setProjectAnnotations([previewAnnotations])

beforeAll(project.beforeAll)
