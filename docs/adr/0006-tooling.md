# ADR-0006: Tooling: pnpm, Vite, TypeScript, Biome, Vitest, Playwright, GitHub Actions
- **Status:** Accepted. Outcome finalized in Phase 0 (2026-10-24): versions, the TypeScript 7 decision and the pnpm 11 notes are in the Outcome section below.
- **Date:** 2026-10-24 · **Phase:** planning

## Context
We need fast iteration, strict typing, cheap linting and formatting, unit tests for pure logic, real-browser E2E for a WebGPU game, and CI. One AI developer maintains all of it, so fewer tools with fewer configuration surfaces is better.

## Decision
| Concern | Tool | Planning-time version |
|---|---|---|
| Package manager | pnpm (`packageManager` pinned; `save-exact=true`) | 11.21 |
| Runtime | Node (version pinned in `.nvmrc`) | 26.x on the dev machine |
| Bundler / dev server | Vite (+ @vitejs/plugin-react) | 8.3 / 6.1 |
| Language | TypeScript strict | 7.0 (native). **Fallback: latest 6.x** if TS 7 breaks the toolchain |
| Lint + format | Biome | 2.6 |
| Unit tests | Vitest | 5.0 |
| E2E | Playwright (`@playwright/test`), Chromium; plus Playwright MCP for agent runtime checks | 1.64 |
| CI | GitHub Actions: install → check → build → e2e (WebGL project) | — |
| Layer rules | custom `scripts/check-layers.ts` (plus Biome `noRestrictedImports` if it fits) | — |

## Consequences
- ✅ Biome replaces ESLint and Prettier: one fast tool with no dependency on the TypeScript compiler API, which matters with TS 7's native compiler.
- ✅ The E2E `webgl` project runs in CI headless. WebGPU E2E runs locally (headed or flagged Chromium) and via Playwright MCP.
- ⚠️ TS 7 is new; some type-aware tooling may lag. The Phase 0 check decides.

## Outcome (filled in by Phase 0)
- Installed versions (P0.4, 2026-10-24): see ARCHITECTURE §2 for the full table. Tooling: pnpm 11.21.0, Node 26.8.2, vite 8.3.5 + @vitejs/plugin-react 6.1.2, typescript 7.0.2, @biomejs/biome 2.6.2, vitest 5.0.5, @playwright/test 1.64.1.
- **pnpm 11 differences from the plan:** pnpm 11 reads only auth/registry settings from `.npmrc`, so `saveExact: true` lives in `pnpm-workspace.yaml` and there is no `.npmrc`. pnpm 11 also enforces a default `minimumReleaseAge` of one day on install, with a lockfile supply-chain check. We keep that default. Biome 2.6.3 was published the same day as P0.4, so we pinned **2.6.2** rather than adding `minimumReleaseAgeExclude` entries. Rule: never pin a release younger than the gate; wait for it to age instead.
- Two tsconfigs under a references root: `tsconfig.app.json` (src, DOM + `vite/client` + `@webgpu/types`) and `tsconfig.node.json` (configs, scripts, e2e, Node types), both extending `tsconfig.base.json`, so Node globals never leak into browser code.
- TypeScript decision (P0.5): **keep TypeScript 7.0.2** (native `tsc`). It typechecks the app project (DOM, `vite/client`, `@webgpu/types`, React 19 JSX) and the node project (configs, scripts, Vitest test files) in about 1 s. Nothing in our toolchain needs the TS JS API, which TS 7 only exposes under `typescript/unstable/*`: Vite/Vitest transform with Oxc, Playwright with its own transform, Biome is standalone, and `scripts/*.ts` run under Node 26's native type stripping (`erasableSyntaxOnly` in `tsconfig.node.json`). Revisit only if a tool we need imports `typescript` directly.
- Biome (P0.5): `biome.json` uses the recommended preset plus CONVENTIONS rules as errors: `noExplicitAny`, `noNonNullAssertion` (off in tests), `noEnum`, `noNamespace`, `noParameterProperties`, `noDefaultExport` (off in `*.config.ts`), `useImportType` (separated style), `useExportType`, `useNodejsImportProtocol`. Formatting: 2-space indent, single quotes, line width 100. Biome 2.6 also formats Markdown, which we **disable** (docs are hand-written prose); `pnpm-lock.yaml` is excluded. `pnpm lint` = `biome check .` (format + lint + import order), `pnpm format` = `biome check --write .`.
- Playwright WebGPU project status (P0.6): **passes locally**. Playwright's default `chromium` headless shell returns no WebGPU adapter on macOS, but new headless (`channel: 'chromium'`, the full Chromium 156 build) exposes the Apple Metal adapter with no extra flags. The `webgpu` project uses that channel and asserts the backend really is WebGPU. It skips itself on CI (no GPU) and wherever no adapter exists. The `webgl` project uses the default headless shell and is what CI runs. E2E runs against `vite build` + `vite preview` on port 4173. Specs get a typed `renderer` fixture option (`tests/e2e/fixtures.ts`) and typecheck under `tsconfig.e2e.json` (DOM + Node + WebGPU types, because `page.evaluate` callbacks run in the browser).

## Alternatives considered
- **ESLint + Prettier + typescript-eslint:** a richer rule ecosystem, but heavier, slower, and type-aware rules depend on the TS JS API.
- **Bun:** fast, but not installed, and pnpm + Node is the more conventional base for Vite/Playwright/CI.
- **Jest:** slower; Vitest shares the Vite config.
