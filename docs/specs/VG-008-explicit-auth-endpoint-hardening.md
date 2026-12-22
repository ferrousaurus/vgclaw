---
kind: spec
ticket: VG-008
verified: 2026-12-21
---

# Set explicit better-auth hardening instead of relying on defaults

**Purpose:** review the plan to pin better-auth's rate limiting, trusted origins, and
cookie/session options in code instead of inheriting library defaults. This spec covers
only `src/lib/auth.ts` and the auth route pass-through.
**Reader:** the developer reviewing this spec, and the session that plans and executes
VG-008. **Verified:** 2026-12-21.

## Current behavior

- `src/lib/auth.ts:8-10` — the `betterAuth` config sets only `baseURL: ENV.BETTER_AUTH_URL`
  and `secret: ENV.BETTER_AUTH_SECRET`. No `rateLimit`, `trustedOrigins`, `session`, or
  cookie/`advanced` keys exist anywhere in the config object (`src/lib/auth.ts:8-62`).
  (Drift: the ticket cites `src/lib/auth.ts:8-56`; the config now spans lines 8-62 because
  the `discordUsername` before-hook and provider options have grown.)
- `src/lib/auth.ts:11-37` — the only hardening present is a `before` middleware that blocks
  client requests trying to set `discordUsername` directly.
- `src/lib/auth.ts:38-50` — the Discord provider; `src/lib/auth.ts:51-61` — user
  additional fields and the drizzle adapter. Neither adds rate or origin options.
- `src/routes/api/auth/$.ts:4-10` — the GET and POST handlers (lines 7-8) forward the raw
  `Request` to `auth.handler` with no origin or rate check of their own, matching the
  ticket's "raw pass-through" description.
- Library defaults are doing the work. The pinned dependency is `better-auth ^1.7.30`
  (`package.json:39`). Per better-auth's documented defaults (loaded from the
  `better-auth-security-best-practices` skill): rate limiting is enabled in production but
  disabled in development; sensitive sign-in endpoints default to 3 requests per 10 s;
  CSRF/origin validation is on by default; cookies default to `httpOnly`, `secure` in
  production, and `sameSite: "lax"`. None of these are pinned here, so the dev loop —
  which signs in with real Discord credentials per the repo `AGENTS.md` — runs with rate
  limiting off, and an upgrade could silently change any of them.

## Required end state

Mirror of the ticket's Resolution and Verification sections
(`docs/tickets/accepted/08-explicit-auth-endpoint-hardening.md`):

1. `rateLimit` is set explicitly, with a lower window/max on the OAuth callback paths
   (ticket Resolution, first item).
2. `trustedOrigins` is set explicitly to the app origin from `ENV.BETTER_AUTH_URL`
   (ticket Resolution, second item). Better-auth already auto-trusts `baseURL`
   (`src/lib/auth.ts:9`); pinning it documents the intent and survives upgrades.
3. Session/cookie flags (`httpOnly`, `secure`, `sameSite`) are set explicitly rather than
   inherited (ticket Resolution, third item).
4. Sign-in with Discord still works from the app origin in dev and in a prod build
   (ticket Verification, second bullet).
5. A non-GET auth request carrying a foreign origin is rejected by the auth handler
   (ticket Verification, first bullet).

## Constraints

- Import env values through `ENV` from `varlock/env` (already imported at
  `src/lib/auth.ts:4`). `BETTER_AUTH_URL` is declared `@required @type=url` and
  `BETTER_AUTH_SECRET` `@required @sensitive` in `.env.schema:27-31`; no new environment
  variable is required by this ticket. If one is introduced anyway, declare it in
  `.env.schema` (with `@required`/`@sensitive` as appropriate) and refresh `env.d.ts` with
  `pnpm exec varlock codegen`. Never read or print secret values from `.env*` files.
- Keep better-auth's CSRF/origin check enabled — do not set `disableCSRFCheck`
  (better-auth-security-best-practices skill, CSRF section).
- Do not disturb the `discordUsername` before-hook (`src/lib/auth.ts:11-37`), the Discord
  provider block (`src/lib/auth.ts:38-50`), or the user additional fields
  (`src/lib/auth.ts:51-56`). This ticket adds hardening options only.
- Rate-limit storage is a decision for spec review: better-auth supports `memory`,
  `database`, and `secondary-storage` (Redis). The deployment is a single srvx process
  (`package.json:10`), so `memory` is adequate; Redis is available if shared state across
  restarts is wanted.
- Scope limit: one ticket, one problem. No new auth features beyond the three pinned
  option groups above.

## Verification

- Focused suite: if the rate-limit rules, origins, or cookie flags are extracted into an
  exported config object or helper, test that seam directly:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/auth.test.ts`
  (create the file if needed; the `--tsconfig tsconfig.app.json` flag is mandatory).
  The full config cannot be unit-tested without a database, so the ticket's behavioral
  checks below are the primary proof.
- Lint and format the changed files only:
  `pnpm exec oxlint src/lib/auth.ts 'src/routes/api/auth/$.ts'` and
  `pnpm exec oxfmt src/lib/auth.ts 'src/routes/api/auth/$.ts'`.
- Manual runtime checks, mirroring the ticket's Verification section:
  1. Run `pnpm dev`. Send a non-GET auth request with a foreign origin, e.g.
     `curl -i -X POST -H 'Content-Type: application/json' -H 'Origin: https://example.invalid'
     --data '{}' http://localhost:5173/api/auth/sign-in/email`. Confirm the request is
     rejected (error status, not a normal handler result) — better-auth's origin/CSRF
     validation or the new explicit rate limit, not a pass-through.
  2. Sign in with Discord from the app origin in the dev server; confirm the session is
     created and protected pages still open.
  3. Run `pnpm build` and start the prod server (`pnpm start`); confirm sign-in works
     there too.
