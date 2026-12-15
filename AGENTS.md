# VGClaw

`README.md` is the Vite starter template. Use `package.json` for commands and `apphost.mts` for startup order.

## Development

- Use pnpm 12. `pnpm install` puts package skills in `.agents/skills/`. Load the matching skill before working in its area: `drizzle`, `varlock`, `react-start`, `react-router`, `router-query`, `ai-core`, or `devtools-vite-plugin`.
- `pnpm dev` needs a container runtime and the Aspire preview pinned in `mise.toml`. Aspire starts Postgres and Redis, runs `drizzle-kit generate` then `migrate`, and only then starts Vite. The CLI generates `.aspire/`, which `apphost.mts` imports.
- `pnpm vite:dev` skips that setup. Supply the services and variables Aspire normally provides: `DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL`. Aspire does not supply `OPENROUTER_API_KEY` for chat.
- After changing `src/lib/db/schema.ts`, check for a new `drizzle/` folder on the next `pnpm dev`. Commit `migration.sql` and `snapshot.json` together. Even standalone `pnpm exec drizzle-kit generate` requires `DATABASE_URL` because `drizzle.config.ts` checks it on load.

## Verification

- No test script or CI workflow is configured. Run `pnpm lint` or `pnpm exec oxlint <files>` for a focused check.
- `pnpm build` runs `pnpm exec tsc -b` before Vite. Known blocker: TypeScript 7 reports TS5090 because the `@pkmn/mods/*` target in `tsconfig.app.json` lacks a leading `./`.
- Use `pnpm exec oxfmt <files>` only on changed files. `pnpm fmt` and `pnpm fmt:check` also include generated code.

## Source and generated files

- Use `#vgclaw/` for imports from `src/`, including the `.ts` or `.tsx` extension.
- Edit TanStack Start routes in `src/routes/`, not `src/routeTree.gen.ts`. Vite regenerates the tree. For a streaming server handler, see `src/routes/api/chat.ts`.
- In app code, import `ENV` from `varlock/env`. Declare variables in `.env.schema` and run `pnpm exec varlock codegen` to refresh `env.d.ts`. Never read or print secret values from `.env*` files.
- `pnpm codegen` also downloads the latest PokeAPI spec from GitHub and regenerates `src/clients/pokeapi/`, including TanStack Query helpers. Change `openapi-ts.config.ts`, not generated files.
- For Emerald UI geometry and colors, use `docs/ui-elements.md`. Its `Panel.tsx` reference is obsolete. The Mantine theme and font are set in `src/components/utils/Providers.tsx`.
