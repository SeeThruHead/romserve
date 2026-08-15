# Code Understanding

- Use grep, glob, and focused reads to locate relevant code and establish local context. Do not manually trace every import or dependency to infer a symbol's type or API; use the native OpenCode `lsp` tool with `hover` first for that.
- For TypeScript code, hover relevant symbols and expressions before reading their imported definitions, package declarations, or documentation. Use the returned type, requirements, errors, and documentation to decide what further code needs to be read.
- For Effect code, hover the relevant `Effect`, `Schema`, `Context`, `Layer`, and service symbols first so their inferred types, requirements, errors, and returned values are part of the working context.
- When hover is insufficient, use native LSP operations such as `goToDefinition`, `findReferences`, and `documentSymbol` before falling back to text searches or build tools.
- If LSP is unavailable, say so explicitly and then use the least approximate fallback. Do not present an inferred type as an LSP result.
