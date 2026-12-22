---
id: VG-046
name: "Add docker-compose.yml for Aspire-free development"
description: "pnpm dev requires the Aspire CLI, which mise.toml pins behind a macOS-only download URL, so Linux and other Aspire-less environments cannot use the documented flow and must hand-provision Postgres and Redis. Add a docker-compose.yml mirroring apphost.mts so any machine with a container runtime can run the dev stack."
category: infrastructure
severity: medium
priority: 5
urgency: 5
effort: S
status: in-progress
files:
  - apphost.mts:5-13
  - apphost.mts:15-35
  - apphost.mts:37-52
  - mise.toml:4-6
  - .env.schema:13-31
  - drizzle.config.ts:3-7
  - package.json:7-12
  - README.md:17
related: [VG-042]
dependencies: []
---

## Description

`pnpm dev` (`aspire run`, package.json:7) delegates the whole dev environment to Aspire: it starts Redis with RedisInsight and Postgres with PgAdmin (apphost.mts:5-7), generates a `BETTER_AUTH_SECRET` of at least 48 alphanumeric characters (apphost.mts:9-13), runs `drizzle-kit generate` then `drizzle-kit migrate` against the `db` database (apphost.mts:15-35), and only then starts Vite on port 5173 wired with `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` (apphost.mts:37-52).

That flow is unreachable for anyone without the Aspire CLI. Aspire is installed through the mise pin in mise.toml:4-6, whose download URL is macOS-only (`aspire-cli-osx-…`) and pinned to a `17.1.0-preview` build. A Linux contributor — or anyone without mise or that preview — has no supported way to run `pnpm dev`. The documented fallback, `pnpm vite:dev`, expects the developer to supply Postgres and Redis plus every Aspire-injected env var by hand: `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` are `@required` (.env.schema:13-31), and drizzle.config.ts:3-7 throws at load time without `DATABASE_URL`. The repo contains no compose file or Dockerfile today (glob-verified), and README.md documents only one step of that path — the pre-start `pnpm db:migrate` (README.md:17) — leaving service provisioning and the exact connection strings as guesswork. The consequence: onboarding outside macOS means reconstructing the Aspire service set by hand, and every developer solves it differently.

The fix is a root `docker-compose.yml` that mirrors what apphost.mts provisions — Postgres (database `db`, persistent named volume, healthcheck) and Redis (healthcheck), with PgAdmin and RedisInsight as opt-in profiles matching `withPgAdmin()`/`withRedisInsight()` — so any machine with a container runtime gets the same backing services. Scope stays deliberately narrow: the app itself keeps running on the host via `pnpm vite:dev` (Vite HMR and varlock-managed `.env*` files do not belong in a container), and migrations keep running on the host through the existing `pnpm db:generate`/`pnpm db:migrate` scripts (package.json:11-12) exactly as README.md:17 already prescribes. The compose file is additive: `pnpm dev`, apphost.mts, and the Aspire pin are untouched.

## Acceptance Criteria

- A `docker-compose.yml` exists at the repo root and `docker compose config -q` exits 0.
- `docker compose up -d` starts the Postgres and Redis services and both report `healthy` under `docker compose ps` (each service defines a healthcheck); the Postgres service creates a database named `db`, matching `postgres.addDatabase("db")` at apphost.mts:27.
- `docker compose down` preserves Postgres data through a named volume, and `docker compose down -v` resets it.
- PgAdmin and RedisInsight are available as opt-in compose profiles that do not start with a default `docker compose up`, mirroring apphost.mts:5,7.
- README.md documents the Aspire-free flow end to end: `docker compose up -d`; the exact `DATABASE_URL` and `REDIS_URL` values implied by the published ports; a one-command `BETTER_AUTH_SECRET` generation meeting the apphost.mts:11 constraints (at least 48 characters, upper/lower/numeric, no special characters); `BETTER_AUTH_URL=http://localhost:5173`; `pnpm db:migrate` before `pnpm vite:dev`; and the remaining `.env.schema` requirements (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `OPENROUTER_API_KEY`).
- No existing file is modified except README.md: apphost.mts, mise.toml, package.json, and the drizzle config/scripts are untouched.

## Evidence

- mise.toml:6 — `url = "https://ci.dot.net/public/aspire/{{ version }}/aspire-cli-osx-{{ arch() }}-{{ version }}.tar.gz"`: the pinned Aspire CLI only distributes to macOS.
- No `docker-compose*`, `compose.y*ml`, `Dockerfile*`, or `.dockerignore` exists anywhere in the repo (glob-verified).
- README.md:17 — "If you start the app without Aspire, run `pnpm db:migrate` against your database first." — the only documented fragment of the Aspire-free path.

## Pending verification (2026-12-21)

- README walk-through sign-in step: needs real Discord credentials and the registered `http://localhost:5173/api/auth/callback/discord` callback; pending the developer's accept review.
- Aspire regression (`pnpm dev`): not run because the worktree has no real `@required` Discord/OpenRouter env values and the developer's existing Aspire stack holds port 5173; pending the developer's accept review.

See `docs/plans/VG-046-docker-compose-aspire-free-dev.md` for the completion log and verification evidence.
