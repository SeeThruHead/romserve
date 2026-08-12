import boundaries from "eslint-plugin-boundaries"
import importPlugin from "eslint-plugin-import-x"
import tseslint from "typescript-eslint"

// ---------------------------------------------------------------------------
// ESLint handles ONLY architectural boundary enforcement.
// All code quality, TypeScript, and import hygiene rules are in oxlint
// (see .oxlintrc.json) — it's 50-100x faster for those.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Domain packages that must NOT import from each other directly.
// Communication is via the events package only.
// ---------------------------------------------------------------------------
// core is deliberately absent: it is hashing, CAS, DAT parsing and container
// reading — primitives every domain links, with no data or lifecycle of its own.
// A domain must be able to move to its own process, and linking a library does
// not prevent that; importing another domain does.
const domainPackages = [
  "catalog",
  "library",
  "collections",
  "targets",
  "saves",
  "firmware"
]

// ---------------------------------------------------------------------------
// UI layer hierarchy: mantine → base → composite → layout → app
// Each layer can only import from the layer directly below it.
// ---------------------------------------------------------------------------
const uiLayers = [
  { name: "token", pattern: "packages/ui/src/tokens/*" },
  { name: "base", pattern: "packages/ui/src/base/*" },
  { name: "composite", pattern: "packages/ui/src/composite/*" },
  { name: "layout", pattern: "packages/ui/src/layouts/*" },
  { name: "app", pattern: "apps/**/src/**" }
]

export default tseslint.config(
  // ---------------------------------------------------------------------------
  // Architectural boundary rules (ESLint-only — oxlint can't do these)
  // ---------------------------------------------------------------------------
  {
    languageOptions: {
      parser: tseslint.parser
    },
    plugins: {
      "import-x": importPlugin,
      boundaries
    },
    settings: {
      "boundaries/elements": [
        ...domainPackages.map((name) => ({
          type: `domain-${name}`,
          pattern: `packages/${name}/**`
        })),
        { type: "events", pattern: "packages/events/**" },
        { type: "core", pattern: "packages/core/**" },
        // kernel holds branded primitive Schemas only — no services, no IO.
        // Deliberately not a domain, so every package may depend on it.
        { type: "kernel", pattern: "packages/kernel/**" },
        { type: "server", pattern: "packages/server/**" },
        ...uiLayers.map((layer) => ({
          type: `ui-${layer.name}`,
          pattern: layer.pattern
        })),
        { type: "app-web", pattern: "apps/web/**" },
        { type: "app-remote", pattern: "apps/remote/**" },
        { type: "app-player", pattern: "apps/player/**" },
        { type: "app-cli", pattern: "apps/cli/**" }
      ]
    },
    rules: {
      // ------------------------------------------------------------------
      // RULE 1: Domain isolation
      // Domains cannot import from other domains. Only from events package.
      // ------------------------------------------------------------------
      "boundaries/element-types": [
        "error",
        {
          default: "allow",
          rules: domainPackages.flatMap((source) =>
            domainPackages
              .filter((target) => target !== source)
              .map((target) => ({
                from: [`domain-${source}`],
                disallow: [`domain-${target}`],
                message:
                  `Domain "${source}" cannot import from domain "${target}". Use the events package for cross-domain communication.`
              }))
          )
        }
      ],

      // ------------------------------------------------------------------
      // RULE 2: No raw Mantine imports outside base layer
      // Only packages/ui/src/base/** and tokens/** may import @mantine/*
      // ------------------------------------------------------------------
      "import-x/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: "./packages/ui/src/composite/**",
              from: "./node_modules/@mantine/**",
              message: "Composite components must use base components, not raw Mantine imports."
            },
            {
              target: "./packages/ui/src/layouts/**",
              from: "./node_modules/@mantine/**",
              message: "Layouts must use composite/base components, not raw Mantine imports."
            },
            {
              target: "./apps/**",
              from: "./node_modules/@mantine/**",
              message: "App code must use the design system (ui package), not raw Mantine imports."
            }
          ]
        }
      ],

      // ------------------------------------------------------------------
      // RULE 3: No inline styles (use design tokens)
      // ------------------------------------------------------------------
      "no-restricted-syntax": [
        "warn",
        {
          selector: "JSXAttribute[name.name='style']",
          message: "Avoid inline styles. Use design tokens via the token system."
        }
      ]
    }
  },
  // ---------------------------------------------------------------------------
  // RULE 4: No imperative loops — this is a functional codebase.
  // Lives here rather than in oxlint only because oxlint does not implement
  // no-restricted-syntax. Scoped to .ts so the .tsx inline-style rule above
  // keeps its own configuration of this rule.
  // ---------------------------------------------------------------------------
  {
    files: ["**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "ForStatement",
          message:
            "Imperative loops are not used in this codebase. Use map/filter/reduce/flatMap, Effect.forEach/Effect.reduce, a Stream, or a Queue."
        },
        {
          selector: "ForOfStatement",
          message:
            "Imperative loops are not used in this codebase — for...of counts. Use map/filter/reduce/flatMap, Effect.forEach/Effect.reduce, a Stream, or a Queue."
        },
        {
          selector: "ForInStatement",
          message:
            "Imperative loops are not used in this codebase — for...in counts. Use Object.entries/keys/values with array methods."
        }
      ]
    }
  },
  // ---------------------------------------------------------------------------
  // Allow @mantine imports in base components and token files
  // ---------------------------------------------------------------------------
  {
    files: ["packages/ui/src/base/**/*.{ts,tsx}", "packages/ui/src/tokens/**/*.{ts,tsx}"],
    rules: {
      "import-x/no-restricted-paths": "off"
    }
  },
  // ---------------------------------------------------------------------------
  // Ignore non-source files
  // ---------------------------------------------------------------------------
  {
    ignores: [
      "docs/**",
      "node_modules/**",
      "dist/**",
      "env.d.ts",
      "*.config.*"
    ]
  }
)
