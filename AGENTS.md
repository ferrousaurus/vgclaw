# AGENTS.md

VGClaw: a TanStack Start (React 19) app for Pokémon VGC teams and AI chat. It uses Mantine UI, Drizzle and Postgres, Redis, better-auth, and OpenRouter. `README.md` is the unchanged Vite template; ignore it.

## Toolchain
- The toolchain is newer than most training data. Check installed APIs before writing code: TypeScript 7 (native `tsc`), Vite 8 (Rolldown), Zod 4, drizzle-orm/drizzle-kit `1.0.0-rc`, and Mantine 9.
- mise pins Node, pnpm 12, and the Aspire CLI (a preview build pinned in `mise.toml`). Use `pnpm`, not npm or yarn.
- pnpm installs package-provided agent skills into `.agents/skills/` (gitignored). Load the matching skill before you work in that area: `drizzle`, `varlock`, `react-start`, `react-router`, `router-query`, `ai-core`, or `devtools-vite-plugin`.

## Commands
- `pnpm dev` runs `aspire run` (`apphost.mts`). It starts Redis with RedisInsight and Postgres with pgAdmin. Then it runs `drizzle-kit generate`, then `drizzle-kit migrate`, then `pnpm vite:dev` with `DATABASE_URL`, `REDIS_URL`, and the `BETTER_AUTH_*` variables injected. It needs a container runtime.
- `pnpm vite:dev` on its own fails varlock validation unless you supply all required variables yourself. `.env.local` holds only `OPENROUTER_API_KEY`.
- Lint: `pnpm lint` (oxlint, not ESLint).
- Typecheck: `pnpm exec tsc -b`. `pnpm build` runs this before `vite build`.
- Format: oxfmt. `.oxfmtrc.json` ignores nothing, and much of the repo is not formatted yet, so `pnpm fmt` and `pnpm fmt:check` touch generated files too. Format only the files you changed: `pnpm exec oxfmt <files>`.
- The repo has no tests and no CI.

## Generated files (do not edit by hand)
- `src/routeTree.gen.ts`: the TanStack Router plugin regenerates it during dev and build.
- `src/clients/pokeapi/**`: the hey-api PokeAPI client, including TanStack Query helpers such as `pokedexRetrieveOptions`.
- `env.d.ts`: generated from `.env.schema`.
- `pnpm codegen` regenerates both `env.d.ts` and the PokeAPI client. It downloads the spec from GitHub.
- `.aspire/`: the Aspire CLI generates this TypeScript SDK (gitignored). `apphost.mts` imports from it.
- `drizzle/<timestamp>_<name>/`: Drizzle v1 creates one folder per migration (`migration.sql` plus `snapshot.json`). Every `pnpm dev` runs `drizzle-kit generate`, so a schema edit creates a new migration folder on the next start. Commit these folders.

## Code conventions
- Import from `src` with the `#vgclaw/*` subpath import (defined in `package.json` `imports`), and include the file extension. Example: `import X from "#vgclaw/components/PokemonSelect.tsx"`.
- Read environment variables with `import { ENV } from "varlock/env"`, not `process.env`. To add a variable, edit `.env.schema` (decorators set required/sensitive/type), then regenerate `env.d.ts` with `varlock codegen`. Do not print or read secret values from `.env*` files.
- `drizzle.config.ts` throws an error if `DATABASE_URL` is not set, even for `drizzle-kit generate`. The schema is in `src/lib/db/schema.ts`. The better-auth tables (`user`, `session`, `account`, `verification`) live there and are wired up in `src/lib/auth.ts`.
- Routes are TanStack Start file routes in `src/routes/`. Server endpoints use `createFileRoute(...)({ server: { handlers: { POST } } })`; see `src/routes/api/chat.ts`, which streams OpenRouter output over SSE through `@tanstack/ai`.
- The React Compiler is enabled through Babel in `vite.config.ts`.
- Pokémon data comes from `@pkmn/dex` (for example, `Dex.forGen(9)`) together with the PokeAPI client.
- TypeScript 7 rejects non-relative `paths` entries (error TS5090). Prefix them with `./`. The `@pkmn/mods/*` mapping in `tsconfig.app.json` currently breaks `tsc -b` for this reason.

## UI direction
- The app imitates the Pokémon Emerald UI. The font is `public/pokemon-emerald.otf`, and the Mantine theme is in `src/components/utils/Providers.tsx`. `docs/ui-elements.md` is the reconstruction spec, with geometry, palettes, and components. Its notes about `Panel.tsx` and `src/pages/index.tsx` are out of date: `Panel` no longer exists.
