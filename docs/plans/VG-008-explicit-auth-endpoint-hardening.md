---
ticket: VG-008
title: "Set explicit better-auth hardening instead of relying on defaults"
---

## Goal

The `betterAuth` config in `src/lib/auth.ts` pins its own `rateLimit`,
`trustedOrigins`, and cookie flags instead of inheriting library defaults, so a
non-GET auth request carrying a foreign origin is rejected and sign-in with
Discord still works from the app origin in dev and in a prod build. Mirrors the
ticket's Resolution and Verification sections
(`docs/tickets/accepted/08-explicit-auth-endpoint-hardening.md:29-34`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-008-explicit-auth-endpoint-hardening.md`; every citation below
was re-opened and still matches:

- `src/lib/auth.ts:8-10` — the config sets only `baseURL: ENV.BETTER_AUTH_URL`
  and `secret: ENV.BETTER_AUTH_SECRET`. No `rateLimit`, `trustedOrigins`,
  `session`, or cookie/`advanced` keys exist anywhere in the config object
  (`src/lib/auth.ts:8-62`).
- `src/lib/auth.ts:11-37` — the only hardening present is the `before`
  middleware that blocks client requests trying to set `discordUsername`
  directly. `src/lib/auth.ts:38-50` is the Discord provider;
  `src/lib/auth.ts:51-61` is user additional fields and the drizzle adapter.
  None add rate or origin options.
- `src/routes/api/auth/$.ts:4-10` — the GET and POST handlers (lines 7-8)
  forward the raw `Request` to `auth.handler` with no origin or rate check of
  their own.
- Library defaults are doing the work: `better-auth ^1.7.30`
  (`package.json:39`). Rate limiting is enabled in production but disabled in
  development; sign-in endpoints default to 3 requests per 10 s; CSRF/origin
  validation is on by default; cookies default to `httpOnly`, `secure` in
  production, and `sameSite: "lax"`. The dev loop signs in with real Discord
  credentials (repo `AGENTS.md`), so it runs with rate limiting off, and an
  upgrade could silently change any of these defaults.

## Implementation steps

1. **Add `src/lib/auth-hardening.ts`** exporting a pure
   `buildAuthHardening(betterAuthUrl: string)` that returns the three pinned
   option groups, with a comment explaining each:
   - `rateLimit: { enabled: true, window: 10, max: 100, storage: "memory",
     customRules: { "/api/auth/callback/discord": { window: 60, max: 5 } } }`.
     `enabled: true` pins production-on limiting so the dev loop (real Discord
     credentials) also gets it — the library default disables limiting in dev.
     `window: 10, max: 100` pin the documented defaults so an upgrade cannot
     silently change them. `storage: "memory"` because the deployment is a
     single srvx process (`package.json:10`); Redis-backed limiting adds shared
     state across restarts that nothing needs today (spec constraint).
     The custom rule gives the OAuth callback path the lower window/max the
     ticket requires; 5 per 60 s tolerates normal sign-in retries without
     permitting callback hammering.
   - `trustedOrigins: [betterAuthUrl]` — better-auth already auto-trusts
     `baseURL` (`src/lib/auth.ts:9`); pinning it documents the intent and
     survives upgrades (spec Required end state, item 2).
   - `advanced: { useSecureCookies: betterAuthUrl.startsWith("https://"),
     defaultCookieAttributes: { sameSite: "lax" } }` — deriving
     `useSecureCookies` from the pinned URL's protocol reproduces better-auth's
     HTTPS check explicitly and keeps dev on `http://localhost` usable;
     `sameSite: "lax"` pins the documented default.
   - Do **not** set `disableCSRFCheck` (CSRF stays on) and do **not** pin
     session lifetimes (`expiresIn`/`updateAge`/`cookieCache`) — out of the
     ticket's scope.
2. **Spread it into the auth config** in `src/lib/auth.ts`:
   `...buildAuthHardening(ENV.BETTER_AUTH_URL)` next to `baseURL`/`secret`
   (lines 9-10). Keep the `discordUsername` before-hook (lines 11-37), the
   Discord provider (lines 38-50), the additional fields (lines 51-57), and the
   drizzle adapter (lines 58-61) untouched — this ticket adds hardening options
   only. No new environment variable is needed; if one were introduced anyway,
   declare it in `.env.schema` with `@required`/`@sensitive` as appropriate and
   refresh `env.d.ts` with `pnpm exec varlock codegen`. Never read or print
   secret values from `.env*` files.
3. **Leave `src/routes/api/auth/$.ts` unchanged.** The raw pass-through is
   correct: better-auth's origin/CSRF validation and rate limiter run inside
   `auth.handler`, which is where the foreign-origin rejection comes from.
4. **Add `src/lib/auth-hardening.test.ts`** (node:test, repo pattern): assert
   `rateLimit.enabled` is true, the callback custom rule is `window: 60,
   max: 5`, `trustedOrigins` equals the passed URL, `useSecureCookies` is true
   for an `https://` URL and false for an `http://` URL, and `sameSite` is
   `"lax"`.

Settled choice — where the hardening lives: the spec suggested testing
`src/lib/auth.ts` directly, but `auth.ts` instantiates `betterAuth` with the
drizzle adapter and the db client at import time, so importing it in a test
drags in the database (the spec itself notes the full config cannot be
unit-tested without one). A standalone pure module keeps the same seam
testable with no database.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/auth-hardening.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — the config keys must typecheck against better-auth's options.
- `pnpm exec oxfmt src/lib/auth.ts src/lib/auth-hardening.ts src/lib/auth-hardening.test.ts`
  — changed files only.
- Manual runtime checks, mirroring the ticket's Verification section:
  1. Run `pnpm dev`. Send a non-GET auth request with a foreign origin:
     `curl -i -X POST -H 'Content-Type: application/json' -H 'Origin: https://example.invalid' --data '{}' http://localhost:5173/api/auth/sign-in/email`
     — confirm the request is rejected (error status, not a normal handler
     result).
  2. Rate-limit check: send more than 5 requests within a minute to the OAuth
     callback path (e.g. repeated `POST /api/auth/callback/discord` with a
     junk body) and confirm 429 responses once the rule engages.
  3. Sign in with Discord from the app origin in the dev server; confirm the
     session is created and protected pages still open.
  4. Run `pnpm build`, start the prod server (`pnpm start`), and confirm
     sign-in works there too.

## Rollback and risks

- **Revert**: restore `src/lib/auth.ts` to its two-line env-only config,
  delete `src/lib/auth-hardening.ts` and its test. No schema, no migrations,
  no env changes.
- **Risk: pinned limits too tight for real use** — the callback rule (5/min)
  and the global 100/10 s are constants; tuning is a one-line edit each.
- **Risk: `useSecureCookies` keyed off the URL protocol** — if a deployment
  ever terminates TLS in front of an `http://` `BETTER_AUTH_URL`, cookies
  would not get the `secure` flag; file a follow-up if that topology appears.
- **Follow-ups worth filing as new tickets** (never folded in here): a
  rate-limit rule for the sign-in initiation endpoint
  (`/api/auth/sign-in/social`); Redis/`secondary-storage` rate limiting if the
  deployment ever goes multi-process; pinning session lifetimes
  (`expiresIn`/`updateAge`/`cookieCache`).

## Completion log

- **What changed:** Added `src/lib/auth-hardening.ts` with the pure
  `buildAuthHardening(betterAuthUrl)` helper that returns the pinned
  `rateLimit` (on in every environment, 10 s / 100 requests globally, memory
  storage, 60 s / 5 requests for `/api/auth/callback/discord`),
  `trustedOrigins: [betterAuthUrl]`, and `advanced` (`useSecureCookies`
  derived from an `https://` URL, `sameSite: "lax"`) option groups. Spread it
  into the `betterAuth` config in `src/lib/auth.ts` right after `baseURL` and
  `secret`. Added `src/lib/auth-hardening.test.ts` covering the callback rule,
  the trusted-origin list, HTTPS vs HTTP secure-cookie selection, and the
  `sameSite` value. `src/routes/api/auth/$.ts` is untouched (raw pass-through).
- **Deviations:** None to the planned behavior. The first `pnpm build` failed
  on missing required env variables (no secrets in this worktree), so a
  gitignored `.env.local` with clearly non-secret placeholder values was
  created for the build command only; it is not committed. After the build,
  the `as const` on the returned object was narrowed to literal assertions on
  `storage` and `sameSite` because `readonly [string]` is not assignable to
  better-auth's mutable `trustedOrigins: string[]` type.
- **Verification evidence:** All run from the worktree.
  - `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/auth-hardening.test.ts` — exit 0, 4 tests passed.
  - `pnpm exec oxfmt src/lib/auth.ts src/lib/auth-hardening.ts src/lib/auth-hardening.test.ts` — exit 0.
  - `pnpm lint` — exit 0 (oxlint + react-doctor, no issues).
  - `pnpm build` — first run exit 1 (missing required varlock env vars), re-run with the placeholder `.env.local` exit 0.
  - Manual runtime checks (foreign-origin rejection, callback rate-limit flood, Discord sign-in in dev and prod build) cannot run from a worktree; they are pending the developer's accept review.
