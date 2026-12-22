---
ticket: VG-046
title: "Add docker-compose.yml for Aspire-free development"
---

## Goal

A valid `docker-compose.yml` at the repo root starts Postgres (database
`db`) and Redis with healthchecks, named-volume persistence, and opt-in admin
UIs; the README documents the full Aspire-free path end to end; and the
Aspire flow (`pnpm dev`) keeps working unchanged. Everything is additive
except the README section.

## Current behavior

`pnpm dev` runs `aspire run` (`package.json:7`). Aspire provisions the whole
environment (verified 2026-12-21):

- Redis named `cache` with RedisInsight, and Postgres named `postgres` with
  PgAdmin (`apphost.mts:5-7`).
- A generated `better-auth-secret` parameter: at least 48 characters with
  lower, upper, and numeric characters and no special characters, stored as a
  secret and persisted (`apphost.mts:9-13`).
- `drizzle-generate` (`pnpm exec drizzle-kit generate --config=drizzle.config.ts`)
  after Postgres is up, with `DATABASE_URL` and `BETTER_AUTH_SECRET` set
  (`apphost.mts:15-25`).
- The `db` database: `postgres.addDatabase("db")` (`apphost.mts:27`).
- `drizzle-migrate` (`pnpm exec drizzle-kit migrate`) after the database and
  after generate completes with exit code 0 (`apphost.mts:30-35`).
- The Vite app on port 5173, wired with `REDIS_URL`, `DATABASE_URL`,
  `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` from the HTTP endpoint, waiting
  for Redis, the database, and migrate completion (`apphost.mts:37-52`).

Aspire installs through mise and is macOS-only: version
`17.1.0-preview.1.26611.1` with an `osx` tarball URL (`mise.toml:4-7`).

The fallback is under-documented. `pnpm vite:dev` skips Aspire
(`package.json:8`), but the developer must hand-provision Postgres and Redis
and supply every required env var: `REDIS_URL`, `DATABASE_URL`,
`BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` are `@required`
(`.env.schema:13-14,24-31`), and `drizzle.config.ts:3-7` throws at load time
without `DATABASE_URL`. The Discord credentials are also `@required` and sit
at `.env.schema:33-38` (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`);
`OPENROUTER_API_KEY` is required at `.env.schema:7-8`.

`README.md:17` is the only Aspire-free fragment today: "If you start the app
without Aspire, run `pnpm db:migrate` against your database first."
`README.md:5-7` documents the Discord OAuth setup and the
`http://localhost:5173/api/auth/callback/discord` redirect. A glob over the
repo confirms no `docker-compose*`, `compose.y*ml`, `Dockerfile*`, or
`.dockerignore` exists.

## Implementation steps

Run each step in the ticket's worktree. No existing runtime file changes:
`apphost.mts`, `mise.toml`, `package.json`, and `drizzle.config.ts` stay
untouched, and the app never runs in a container — compose provisions backing
services only, migrations stay on the host, and `pnpm vite:dev` remains the
app's launch command.

1. **Add `docker-compose.yml`** at the repo root with:

   - `postgres` service: pinned image `postgres:17-alpine`, environment
     `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=postgres`,
     `POSTGRES_DB=db`, port mapping `5432:5432`, named volume
     `pgdata:/var/lib/postgresql/data`, and a healthcheck of
     `pg_isready -U postgres -d db`.
   - `redis` service: pinned image `redis:7-alpine`, port mapping
     `6379:6379`, healthcheck `redis-cli ping`, no volume.
   - `pgadmin` (`dpage/pgadmin4`) and `redisinsight` (`redis/redisinsight`)
     services under one compose profile named `tools`, with no port collision
     with 5432/6379 and no default start.
   - A top-level `volumes:` block declaring `pgdata`.

   Why: acceptance criteria 1-4. Why these choices, where the spec left them
   open: the image pins (`postgres:17-alpine`, `redis:7-alpine`) are a
   reviewable decision — no Postgres or Redis version is pinned anywhere in
   the repo today, and Aspire's `addPostgres`/`addRedis` manage their own
   images (`apphost.mts:5,7`), so the pins mirror intent, not exact images.
   The database name `db` mirrors `apphost.mts:27`. Redis gets no volume
   because Aspire's Redis is a cache (`apphost.mts:5`) and the ticket's
   volume criterion covers Postgres data only. One `tools` profile covers
   both admin UIs, matching the spec's profile example and mirroring the
   bundled RedisInsight and PgAdmin.

2. **Add the README section.** In `README.md`, add a "Run without Aspire"
   section after the theme/migration section, and update the fragment at
   `README.md:17` ("If you start the app without Aspire...") to point at it.
   Keep the Aspire flow (`pnpm dev`) documented as-is — the compose path is
   additive. The section covers, in order:

   1. `docker compose up -d` (and
      `docker compose --profile tools up -d` for PgAdmin and RedisInsight).
   2. The exact connection values implied by the published ports:
      `DATABASE_URL=postgres://postgres:postgres@localhost:5432/db` and
      `REDIS_URL=redis://localhost:6379`. Decision: the credentials are the
      compose file's dev-only defaults, so the README values are derivable
      from the compose file itself, as the spec's mirror constraint requires.
   3. A one-command `BETTER_AUTH_SECRET` generation meeting the
      `apphost.mts:11` constraints (at least 48 characters, upper, lower,
      and numeric, no special characters):
      `LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 64`.
   4. `BETTER_AUTH_URL=http://localhost:5173`.
   5. Exporting `DATABASE_URL` (at minimum) in the shell before running
      `pnpm db:migrate`, then `pnpm vite:dev`. Why: `drizzle-kit` does not
      read `.env*` files and `drizzle.config.ts:5-7` throws at load time
      without `DATABASE_URL` in the process environment — unlike
      `pnpm vite:dev`, which loads env through varlock.
   6. The remaining required vars: `DISCORD_CLIENT_ID`,
      `DISCORD_CLIENT_SECRET` (`README.md:5-7` already explains the OAuth2
      callback registration), and `OPENROUTER_API_KEY`.

   Do not touch the Vite starter boilerplate sections of the README — that
   cleanup is ticket VG-056, not this plan.

## Verification

No `tsx --test` suite exercises compose files; the checks are the Docker CLI
and a README walk-through.

- Config check: `docker compose config -q` exits 0.
- Health check: `docker compose up -d`, then `docker compose ps` — both
  services report `healthy`, and
  `docker compose exec postgres psql -U postgres -lqt` lists a database named
  `db`.
- Volume check: create a table via `docker compose exec postgres psql`,
  run `docker compose down`, then `docker compose up -d` — the data
  persists. Run `docker compose down -v` — the data resets.
- Profile check: a default `docker compose up -d` starts exactly two
  services; `docker compose --profile tools up -d` additionally starts
  PgAdmin and RedisInsight.
- README walk-through: on a clean checkout, follow the new README section end
  to end — compose up, set the four required vars plus Discord credentials
  and `OPENROUTER_API_KEY` in `.env.local`, export `DATABASE_URL` and run
  `pnpm db:migrate`, then `pnpm vite:dev`, then sign in with the registered
  Discord callback.
- Aspire regression: run `pnpm dev` once and confirm the Aspire flow still
  starts normally — no runtime file changed, so this confirms the additive
  claim.
- Format: `pnpm exec oxfmt docker-compose.yml README.md` — `oxfmt.config.ts:4`
  has `ignorePatterns: []`, so the formatter covers both files. Skip
  `oxlint`: it lints JavaScript/TypeScript, not YAML or Markdown.

## Rollback and risks

- **Revert path.** Delete `docker-compose.yml` and the README section.
  Nothing else changed, so the revert is two file operations.
- **Port collisions.** Host ports 5432 and 6379 may already be in use on a
  developer machine. The README can note that the host side of a port mapping
  can change, with the `DATABASE_URL`/`REDIS_URL` values changing to match —
  but the documented defaults stay 5432/6379 so the values stay derivable.
- **Dev-only credentials.** The compose Postgres password (`postgres`) is a
  local development default. The README must present it that way and never as
  deployment guidance; the app still runs on the host with varlock-managed
  `.env*` files.
- **Image pins age.** `postgres:17-alpine` and `redis:7-alpine` will need
  periodic bumps, and nothing automates them.
- **Follow-up tickets to file (not folded in):** none required by this
  ticket. Existing neighbors stay separate: VG-056 owns the README boilerplate
  cleanup, VG-042 owns the drizzle generate-on-boot concern, and VG-055 owns
  the Aspire pin TODO.

## Completion log (2026-12-21)

This lane adds a Compose file for the backing services and documents the
Aspire-free path. A machine with Docker can now run the backing services
without the macOS-only Aspire CLI. The app and migrations still run on the
host.

**What changed:**

- **`docker-compose.yml` (new, 44 lines).**
  - `postgres` uses `postgres:17-alpine` with `POSTGRES_USER=postgres`,
    `POSTGRES_PASSWORD=postgres`, and `POSTGRES_DB=db`. It publishes
    `5432:5432`, mounts the named volume `pgdata` at
    `/var/lib/postgresql/data`, and has the healthcheck
    `pg_isready -U postgres -d db`.
  - `redis` uses `redis:7-alpine`, publishes `6379:6379`, and has the
    healthcheck `redis-cli ping`. It has no volume.
  - `pgadmin` uses `dpage/pgadmin4` on host port `5050`. `redisinsight` uses
    `redis/redisinsight` on host port `5540`. Both services are under the
    `tools` profile, so a default `docker compose up` does not start them.
  - A top-level `volumes:` block declares `pgdata`.
- **`README.md`.** The old one-line fragment at `README.md:17` now links to
  the new "Run without Aspire" section at `README.md:19-54`. The section
  covers Compose startup, the connection URLs, secret generation,
  `BETTER_AUTH_URL`, `pnpm db:migrate` before `pnpm vite:dev`, and the Discord
  and OpenRouter values. The Vite starter sections are unchanged.
- **Plan and spec.** Both files are copied into the lane at `docs/plans/` and
  `docs/specs/` so the completion record travels with the branch.
- **Ticket.** `docs/tickets/accepted/46-docker-compose-aspire-free-dev.md` is set to
  `in-progress` and names the two pending checks.
- **Runtime files untouched.** `apphost.mts`, `mise.toml`, `package.json`, and
  `drizzle.config.ts` are unchanged.

**Deviations and notes:**

- **Worktree creation used the wrong repository.** `opencode.worktree_create`
  created the lane under `/Users/jordanrust/source/ferrousaurus/vgclaw-opencode`
  (the VGC repository), not `vgclaw`. The lane therefore runs from a manual
  git worktree at
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-046-docker-compose-aspire-free-dev`
  on branch `VG-046-docker-compose-aspire-free-dev`, with the session moved
  there. The stray wrong-repo worktree at
  `/Users/jordanrust/.local/share/opencode/worktree/ff5d07/VG-046-docker-compose-aspire-free-dev`
  was left in place, unmodified, because the skill forbids removing worktrees
  without an explicit request.
- **Tools ports and PgAdmin credentials were chosen here.** The plan left the
  admin UI ports open, so PgAdmin uses 5050 and RedisInsight uses 5540. Both
  avoid 5432, 6379, and 5173. PgAdmin also gets local development defaults
  `PGADMIN_DEFAULT_EMAIL=admin@example.com` and
  `PGADMIN_DEFAULT_PASSWORD=admin`, because `dpage/pgadmin4` refuses to start
  without them.
- **A pre-existing `vgclaw` Compose stack held the ports.** Four containers
  from a deleted `/Users/jordanrust/source/ferrousaurus/vgclaw/docker-compose.yml`
  (`vgclaw-postgres-1`, `vgclaw-redis-1`, `vgclaw-pgadmin-1`,
  `vgclaw-redisinsight-1`) held ports 5432, 6379, 5050, and 5540. The first
  `docker compose up -d` failed because port 6379 was taken. The four
  containers were stopped for the checks and started again afterward; all four
  are healthy again. The lane's own containers and volume were torn down.
- **`.dockerignore` already exists.** The plan's Current behavior says no
  `.dockerignore` exists, but `.dockerignore` is tracked (added by commit
  `2a8b015`, "Add Dockerfile"). It was left untouched. This did not affect the
  steps.
- **The README walk-through used placeholder credentials.** A temporary
  gitignored `.env.local` held placeholder values for the Discord and
  OpenRouter variables so the migration and Vite steps could run. It was
  deleted after the check. The sign-in step was not tested.
- **Vite picked port 5174 in this session.** The developer's long-running
  Aspire stack holds port 5173 (`dcp`, PID 73786). Vite reported "Port 5173 is
  in use, trying another one..." and served the app at `http://localhost:5174/`.

**Verification evidence:**

- **Step setup.** `pnpm install` exited 0. `git switch -c VG-046-docker-compose-aspire-free-dev` exited 0.
- **Citation check.** Every cited path and line range matched the worktree at
  branch point `ae92d80`. The `.dockerignore` discrepancy is noted above.
- **Format.** `pnpm exec oxfmt docker-compose.yml README.md` exited 0
  ("Finished in 21ms on 2 files").
- **Config check.** `docker compose config -q` exited 0.
- **Health check.** First `docker compose up -d` exited 1 because
  `127.0.0.1:6379` was already allocated. After the conflicting stack was
  stopped, `docker compose up -d` exited 0. `docker compose ps` exited 0 and
  showed `postgres` and `redis` both `Up ... (healthy)`.
  `docker compose exec -T postgres psql -U postgres -lqt` exited 0 and listed
  the `db` database.
- **Volume check.** Creating `persist_check` with row 42 exited 0.
  `docker compose down` exited 0. `docker compose up -d` exited 0.
  `SELECT count(*) FROM persist_check;` returned 1 (exit 0). `docker compose
  down -v` exited 0. `docker compose up -d` exited 0. `SELECT
  to_regclass('public.persist_check');` returned empty (exit 0), so the data
  reset.
- **Profile check.** A default `docker compose up -d` had exactly two services
  (`postgres`, `redis`). `docker compose --profile tools up -d` exited 0, and
  `docker compose --profile tools ps` exited 0 with four services: `pgadmin`,
  `postgres`, `redis`, `redisinsight`.
- **README walk-through (partial).**
  - `LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 64` produced a
    64-character secret. It has upper, lower, and numeric characters and no
    special characters.
  - `export DATABASE_URL=postgres://postgres:postgres@localhost:5432/db` then
    `pnpm db:migrate` exited 0 and reported "migrations applied successfully".
    `\dt` listed 10 tables (exit 0).
  - `pnpm vite:dev` started Vite and `curl` to `http://localhost:5174/`
    returned HTTP 200. The process was stopped after the check.
- **Teardown and restore.** `docker compose --profile tools down -v` exited 0.
  The lane's containers, network, and `vg-046...` volume are gone. The four
  pre-existing `vgclaw` containers were started again (exit 0) and report
  healthy.
- **Lint.** `pnpm exec oxlint` was skipped as the plan says: it lints
  JavaScript/TypeScript only.
- **No-code suites.** No `tsx --test` suite covers Compose files, so none was
  run.

**Pending checks (ticket stays `in-progress`):**

- **README walk-through sign-in step.** Not tested. It needs real Discord
  credentials and a registered `http://localhost:5173/api/auth/callback/discord`
  callback. This is left for the developer's accept review.
- **Aspire regression (`pnpm dev`).** Not run. The worktree has no real values
  for the `@required` Discord and OpenRouter variables (`DISCORD_CLIENT_ID`,
  `DISCORD_CLIENT_SECRET`, `OPENROUTER_API_KEY`), and the developer's existing
  Aspire stack holds port 5173. Secret values from the main checkout were
  never read or copied. This is left for the developer's accept review.
