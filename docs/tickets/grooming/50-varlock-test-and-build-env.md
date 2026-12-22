---
id: VG-050
name: "Provide a sanctioned varlock environment for tests and worktree builds"
description: "node:test suites and fresh-worktree builds have no varlock environment: importing any module that reads ENV throws under tsx, and pnpm build fails on the six required variables. Execution lanes improvise private workarounds; give them one shared mechanism."
category: infrastructure
severity: low
priority: 4
urgency: 6
effort: S
status: grooming
files:
  - src/lib/redis/client.ts:2
  - src/routes/api/chat.ts:17
related: [VG-011]
dependencies: []
---

## Description

Two execution lanes hit the same missing infrastructure on 2026-12-21 and
each invented a private workaround:

- **Tests.** Under `tsx --test` there is no Vite plugin, so varlock's ENV is
  never initialized. VG-011's suite (`src/lib/redis/client.test.ts`) had to
  seed `process.env.__VARLOCK_ENV` with a hand-built pre-resolved env blob
  plus a dummy `REDIS_URL` before it could import
  `src/lib/redis/client.ts`, which reads `ENV.REDIS_URL` at import
  (`src/lib/redis/client.ts:2`). VG-002 avoided the problem only by
  extracting validation into a module that never imports `varlock/env`
  (`src/routes/api/chat.ts:17` still does, so a route-level test would hit
  it).
- **Builds.** `pnpm build` in a fresh worktree fails varlock config
  validation because there is no `.env` and the six required variables are
  empty. VG-002's lane had to re-run the build with non-secret placeholder
  values for `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`,
  `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET`.

The consequence: every future lane re-improvises env setup, and the
verification commands in plans are not self-contained — they depend on
lane-local knowledge that is not written down.

The design is undecided: a shared test helper, a varlock-native test mode,
a sanctioned placeholder `.env` procedure for worktrees, or something else.

## Acceptance Criteria

Draft criteria — the ticket stays `grooming` until the design is chosen:

- A test file can import a module that reads `ENV` without defining
  lane-local env seeding.
- `pnpm build` in a fresh worktree (no `.env`) succeeds using only the
  sanctioned mechanism.
- No secret values are ever required or printed by the mechanism.
