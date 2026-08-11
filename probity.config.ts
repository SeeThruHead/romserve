import { defineConfig, enforceTdd } from "@nizos/probity"

/**
 * Red-green-refactor, enforced on source but not on tests: a write to a
 * `.test.ts` is how red gets written, so gating it would deadlock the cycle.
 *
 * Schemas, migrations and generated data are excluded. `systems.ts` is a
 * hand-checked table of 144 platform names — there is no failing test that
 * "snes exists" could sensibly precede.
 */
export default defineConfig({
  rules: [
    {
      files: [
        "packages/*/src/**/*.ts",
        "apps/*/src/**/*.ts",
        "!**/*.test.ts",
        "!**/testing/**",
        "!**/sql/migrations/**",
        "!packages/kernel/src/systems.ts"
      ],
      rules: [enforceTdd()]
    }
  ]
})
