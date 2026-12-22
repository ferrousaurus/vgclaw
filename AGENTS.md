# VGClaw

`README.md` documents Discord OAuth setup (above the Vite starter template). Use `package.json` for scripts and `apphost.mts` for Aspire startup order.

## Development

- Use pnpm 12. `pnpm install` puts package skills in `.agents/skills/`; `skills-lock.json` tracks additional skills. Load the matching skill before working in its area.
- Executing a plan from `docs/plans/` runs in a dedicated OpenCode worktree (`opencode.worktree_create` + `opencode.session.move`, one per ticket). Use the native worktree tools, not the oh-my-opencode-slim `.slim/worktrees` git protocol; `vgclaw-executing-plan` has the details.
- `pnpm dev` needs a container runtime and the Aspire preview pinned in `mise.toml`. Aspire starts Postgres and Redis, runs `drizzle-kit generate` then `migrate`, and only then starts Vite on port `5173`. The CLI generates `.aspire/`, which `apphost.mts` imports.
- `pnpm vite:dev` skips Aspire; supply Postgres, Redis, and the env vars Aspire normally injects (`DATABASE_URL`, `REDIS_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`). Even with `pnpm dev`, supply `@required` `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` (`.env.schema`, `README.md`), plus `OPENROUTER_API_KEY` for chat.
- After changing `src/lib/db/schema.ts`, check for a new `drizzle/` folder on the next `pnpm dev` and commit `migration.sql` and `snapshot.json` together. Standalone `pnpm db:generate` still requires `DATABASE_URL` because `drizzle.config.ts` reads `process.env.DATABASE_URL` on load.
- Protected routes and `/api/chat` gate on `getAccountAccess()` (`src/lib/account-access.ts`), which queries `user.approved` and `user.isAdmin` in Postgres; new Discord accounts default to `approved: false`.

## Verification

- Run the `node:test` suites (`src/**/*.test.{ts,tsx}`) with `pnpm test`, or `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` for specific files. The `--tsconfig tsconfig.app.json` flag is required: tsx skips the solution-style root `tsconfig.json`, so without it JSX suites compile with the classic `React.createElement` runtime and fail with "React is not defined". Run `pnpm lint` or `pnpm exec oxlint <files>` for linting.
- `pnpm build` runs `tsc -b tsconfig.app.json tsconfig.config.json && vite build` (excluding `tsconfig.apphost.json`).
- Use `pnpm exec oxfmt <files>` only on changed files. `pnpm fmt` and `pnpm fmt:check` also include generated code (`oxfmt.config.ts` has `ignorePatterns: []`).

## Source and generated files

- Use `#vgclaw/` for imports from `src/`, including the `.ts` or `.tsx` extension (`tsconfig.json`, `tsconfig.app.json`).
- Edit TanStack Start routes in `src/routes/`, not `src/routeTree.gen.ts`. Vite regenerates the tree. For a streaming server handler, see `src/routes/api/chat.ts`.
- In app code, import `ENV` from `varlock/env`. Declare variables in `.env.schema` and run `pnpm exec varlock codegen` to refresh `env.d.ts`. Never read or print secret values from `.env*` files.
- `pnpm codegen` also downloads the latest PokeAPI spec from GitHub and regenerates `src/clients/pokeapi/`, including TanStack Query helpers. Change `openapi-ts.config.ts`, not generated files.
- Use `docs/references/screenshots/` (58 Emerald UI game stills) as the primary reference for Emerald UI geometry/colors — `docs/ui-elements.md` is an unverified reconstruction report, so confirm its claims against a still before use (its `Panel.tsx` reference is obsolete; theme/font are set in `src/components/utils/Providers.tsx`) — and `docs/ai-advisor-tools.md` for the AI Advisor tool contract and `@pkmn/*` vs. PokeAPI data bounds.
