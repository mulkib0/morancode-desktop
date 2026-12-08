# MoRanCode Desktop

Fork of DeepSeek Harness (Node >=24.9, pnpm workspaces, ESM TypeScript).
MoRanCode packages live under `packages/moran/*` and `apps/desktop/`; upstream test expectation overrides live in `scripts/moran-excluded-tests.ts`.

## Verification

- `pnpm run typecheck`
- `pnpm run lint`
- `pnpm run verify-design-tokens`
- `pnpm run verify-client-architecture`
- `pnpm run verify-package-hygiene`
- `pnpm run verify-client-ui-i18n`
- `pnpm run verify-plugin-entry-exports`
- `pnpm run verify-export-jsdoc`
- `pnpm run verify-no-unknown-casts`
- `pnpm run test:coverage`
- `pnpm exec vitest run <spec>`
