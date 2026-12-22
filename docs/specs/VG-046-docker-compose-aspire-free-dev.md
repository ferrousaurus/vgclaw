---
kind: spec
ticket: VG-046
verified: 2026-12-21
---

# Add docker-compose.yml for Aspire-free development

**Purpose:** this spec grounds ticket VG-046 so you can review what Aspire
provisions today and what the compose file must mirror. It adds infrastructure
files and README documentation only; no existing runtime file changes.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** 2026-12-21.

## Current behavior

**The Aspire flow.** `pnpm dev` runs `aspire run` (`package.json:7`). Aspire
provisions the whole environment, in this order:

- Redis named `cache` with RedisInsight, and Postgres named `postgres` with
  PgAdmin (`apphost.mts:5-7`).
- A generated `better-auth-secret` parameter: at least 48 characters with
  lower, upper, and numeric characters and no special characters, stored as a
  secret and persisted (`apphost.mts:9-13`).
- `drizzle-generate`: `pnpm exec drizzle-kit generate --config=drizzle.config.ts`,
  after Postgres is up, with `DATABASE_URL` and `BETTER_AUTH_SECRET` set
  (`apphost.mts:15-25`).
- The `db` database: `postgres.addDatabase("db")` (`apphost.mts:27`).
- `drizzle-migrate`: `pnpm exec drizzle-kit migrate`, after the database and
  after generate completes with exit code 0 (`apphost.mts:30-35`).
- The Vite app on port 5173, wired with `REDIS_URL`, `DATABASE_URL`,
  `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` from the HTTP endpoint, waiting
  for Redis, the database, and migrate completion (`apphost.mts:37-52`).

**Why it is unreachable for some machines.** Aspire is installed through mise:
version `17.1.0-preview.1.26611.1` with the URL
`https://ci.dot.net/public/aspire/{{ version }}/aspire-cli-osx-{{ arch() }}-{{ version }}.tar.gz`
— macOS only (`mise.toml:4-7`).

**The fallback the repo does not fully document.** `pnpm vite:dev` skips Aspire
(`package.json:8`), but the developer must hand-provision Postgres and Redis
and supply every required env var. `REDIS_URL`, `DATABASE_URL`,
`BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` are `@required`
(`.env.schema:13-14,24-31`), and `drizzle.config.ts:3-7` throws at load time
without `DATABASE_URL`. Citation drift from the ticket: the Discord
credentials are also `@required` but now sit at `.env.schema:33-38`
(`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`), beyond the ticket's cited
`13-31` range.

**Documentation today.** `README.md:17` is the only Aspire-free fragment:
"If you start the app without Aspire, run `pnpm db:migrate` against your
database first." `README.md:5-7` documents the Discord OAuth setup and the
`http://localhost:5173/api/auth/callback/discord` redirect, which the
compose flow must preserve.

**No container files exist.** A glob over the repo confirms no
`docker-compose*`, `compose.y*ml`, `Dockerfile*`, or `.dockerignore` (matches
the ticket's glob-verified evidence).

**Migration scripts.** `db:generate` and `db:migrate` are standalone scripts
(`package.json:11-12`), so migrations can keep running on the host.

## Required end state

Each item mirrors the ticket's Acceptance Criteria.

1. **Compose file exists and is valid.** A `docker-compose.yml` at the repo
   root passes `docker compose config -q` (AC 1).
2. **Both services start healthy, database named `db`.** `docker compose up
   -d` starts Postgres and Redis; each service defines a healthcheck and
   reports `healthy` under `docker compose ps`. The Postgres service creates a
   database named `db`, mirroring `apphost.mts:27` (AC 2).
3. **Named volume semantics.** `docker compose down` preserves Postgres data
   through a named volume; `docker compose down -v` resets it (AC 3).
4. **Opt-in admin UIs.** PgAdmin and RedisInsight are available as compose
   profiles that a default `docker compose up` does not start, mirroring
   `apphost.mts:5,7` (AC 4).
5. **README documents the full Aspire-free path.** README covers: `docker
   compose up -d`; the exact `DATABASE_URL` and `REDIS_URL` values implied by
   the published ports; a one-command `BETTER_AUTH_SECRET` generation meeting
   the `apphost.mts:11` constraints (at least 48 characters, upper, lower, and
   numeric, no special characters); `BETTER_AUTH_URL=http://localhost:5173`;
   `pnpm db:migrate` before `pnpm vite:dev`; and the remaining `.env.schema`
   requirements — `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
   `OPENROUTER_API_KEY` (`AC 5`; `.env.schema:7-8,33-38`).
6. **Additive only.** No existing file changes except `README.md`:
   `apphost.mts`, `mise.toml`, `package.json`, and the drizzle config and
   scripts stay untouched (AC 6).

## Constraints

- **The app never runs in a container.** Vite HMR and varlock-managed `.env*`
  files stay on the host; compose provisions backing services only
  (ticket Description). `pnpm vite:dev` remains the app's launch command
  (`package.json:8`).
- **Migrations stay on the host.** Migrations run through the existing
  `pnpm db:generate` / `pnpm db:migrate` scripts (`package.json:11-12`),
  exactly as `README.md:17` already prescribes. No migration service in the
  compose file.
- **Mirror, do not re-envision.** Ports, database name, and volume behavior
  mirror what Aspire injects (`apphost.mts:27,41,45-49`), so the README values
  are derivable from the compose file itself.
- **Scope is one ticket.** Do not replace the Aspire flow, do not touch the
  mise pin (`mise.toml:4-7`), and do not address VG-042's drizzle
  generate-on-boot concern here.

## Verification

- **Config check.** `docker compose config -q` exits 0.
- **Health check.** `docker compose up -d`, then `docker compose ps`: both
  services report `healthy`, and Postgres contains a database named `db`
  (check with `docker compose exec postgres psql -U postgres -lqt` or
  equivalent).
- **Volume check.** Create data, run `docker compose down`, then
  `docker compose up -d`: data persists. Run `docker compose down -v`: data
  resets.
- **Profile check.** Default `docker compose up -d` starts exactly two
  services; `docker compose --profile tools up -d` (or the named profiles you
  define) additionally starts PgAdmin and RedisInsight.
- **README walk-through.** On a clean checkout, follow the new README section
  end to end: compose up, set the four required vars plus Discord credentials
  and `OPENROUTER_API_KEY` in `.env.local`, run `pnpm db:migrate`, then
  `pnpm vite:dev`, then sign in with the registered Discord callback.
- **Lint and format.** The compose file is YAML and README is Markdown; if the
  formatter covers them, run `pnpm exec oxfmt docker-compose.yml README.md`;
  otherwise skip. `pnpm exec oxlint README.md` applies only if the repo lints
  Markdown — check before running.
- **No-code suites.** No `tsx --test` suite exercises compose files; skip
  focused suites unless you add a script worth testing.
