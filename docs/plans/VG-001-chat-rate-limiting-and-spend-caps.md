---
ticket: VG-001
title: "Add rate limiting and spend caps to /api/chat"
---

## Goal

`/api/chat` enforces per-user rate, daily-spend, and concurrency caps read
from the database (defaults: 10 requests per minute, $5.00 per day, 2
concurrent streams); admins can view and set each user's caps; the limiter
fails closed — HTTP 503 `limiter_unavailable` — when Redis itself is
unreachable. Mirrors the approved spec
`docs/specs/VG-001-chat-rate-limiting-and-spend-caps.md`, including the
developer's 2026-12-21 edits recorded there.

## Current behavior

Carried from the spec, all citations verified 2026-12-21: the handler
authorizes then generates with nothing in between
(`src/routes/api/chat.ts:38-56`, model at :89-93, generation at :109); no
rate-limiting code exists in `src/`; no caps store exists
(`src/lib/db/schema.ts:18-37`) and admin functions manage approval and
promotion only (`src/lib/admin/server.ts:20-76`); the adapter normalizes
per-request usage and cost into `TokenUsage`
(`node_modules/@tanstack/ai-openrouter/dist/esm/usage.d.ts:25-27`,
`adapters/cost.d.ts:12-16`) and the engine exposes an `addUsage` hook
(`node_modules/@tanstack/ai/dist/esm/types.d.ts:1453`), but nothing in
`src/` consumes usage.

## Implementation steps

1. **Schema and migration.** Add a per-user caps store to
   `src/lib/db/schema.ts`: a `user_chat_caps` table keyed on the user id
   with `rate_per_minute`, `daily_spend_cap_cents` (integer cents — money
   never floats), `max_concurrent_streams`, and timestamps. Generate the
   migration with `pnpm db:generate`, supplying a non-secret placeholder
   `DATABASE_URL` on the command (drizzle.config.ts reads it at load,
   `AGENTS.md`). The new `drizzle/` folder's `migration.sql` and
   `snapshot.json` are committed together in this lane — never one without
   the other.
2. **Caps read rides the access query.** Extend the per-request query in
   `src/lib/account-access.ts:28-38` to left-join the caps and return them
   with the defaults applied when no row exists. The change is additive:
   existing callers of `getAccountAccess` are unaffected.
3. **Limiter module.** New `src/lib/chats/limits.ts` with three Redis
   operations, each taking the caller's cap as a parameter: a token bucket
   (`INCR` + `EXPIRE`, keyed on `access.id`) for the rate; stream counting
   (`INCR` on acquire, `DECR` in a `finally`, including error paths) for
   concurrency; and daily spend (`INCRBY` cents, key expiring at midnight
   UTC) for the budget. A Redis command failure throws a
   `LimiterUnavailable` error — fail closed, logged once
   (`src/lib/redis/client.ts:24-26` already logs the outage).
4. **Wire the route.** In `src/routes/api/chat.ts`, after the access gate
   (:41-51) and before body parsing (:51-56): read the caller's caps from
   the access result; reject over-rate with HTTP 429
   `{"error":"rate_limited"}` plus `Retry-After`; reject over-concurrency
   with 429 `{"error":"concurrent_stream_cap"}`; reject over-budget with
   429 `{"error":"daily_spend_cap"}` plus `Retry-After` until reset; map
   `LimiterUnavailable` to 503 `{"error":"limiter_unavailable"}`. Wrap the
   stream so the concurrency `DECR` always runs. Hook the engine's
   `addUsage` to accumulate each request's reported cost (unreported counts
   as $0) into the daily counter.
5. **Admin functions.** In `src/lib/admin/server.ts`, add
   `getUserChatCaps` and `setUserChatCaps` as `createServerFn` handlers
   gated by `requireAdmin` (:9-18), following the `approveUser` (:56) and
   `promoteUser` (:76) patterns. Unauthenticated, unapproved, or non-admin
   callers receive `forbidden`.
6. **Admin UI.** Join the existing admin surface: locate `AdminModal` via
   `src/components/utils/AppHeader.tsx:282-284` and add a per-user caps
   view and editor following the existing admin list patterns. Admins get
   no special caps of their own.
7. **Tests.** New `src/lib/chats/limits.test.ts`: bucket math at the
   defaults and at a per-user override; keying on `access.id`, never the IP;
   spend accumulation including the no-reported-usage case; `INCR`/`DECR`
   including the error path; `LimiterUnavailable` when Redis commands fail.
   Use a stubbed Redis client, and for the varlock import friction reuse the
   seeding approach already in `src/lib/redis/client.test.ts` (the shared
   fix is VG-050's, not this lane's). New admin-gate tests: the cap
   functions reject unauthenticated, unapproved, and non-admin callers.
   Extend `src/lib/db/schema.test.ts` if it enumerates tables.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/limits.test.ts src/lib/db/schema.test.ts src/lib/chats/stream.test.ts src/lib/chats/history.test.ts <the admin-gate test file>`
  — the `--tsconfig` flag is mandatory.
- `pnpm lint` — source changed.
- `pnpm build` — the chat pipeline file changed; SSE generator types break
  silently (vgclaw-chat-streaming). Supply non-secret placeholder values
  for the six required env vars (varlock validates config at build time).
- `pnpm exec oxfmt <changed files>`.
- **Migration check:** the new `drizzle/` folder holds `migration.sql` and
  `snapshot.json` together, and the lane commit contains both.
- **Runtime checks (developer-run; needs the Aspire stack per `AGENTS.md`):**
  burst 10 requests with a test account and confirm the 11th returns 429
  with a retry window; confirm keying on the session user, not the IP;
  confirm an admin-set cap override takes effect on that user's next
  request.

## Rollback and risks

- **Before merge**, revert means discarding the worktree; the ticket stays
  `defined`. **After merge**, the migration is the one irreversible piece —
  a revert would need a counter-migration, so the review gate before
  merging matters most here.
- **Money is integer cents** — no float drift. **Midnight UTC expiry** is
  computed as seconds-until-reset for `EXPIRE`. **Fail-closed costs
  availability** during Redis blips — the developer's explicit decision,
  recorded in the spec.
- **Only schema ticket in flight:** VG-048 also touches
  `src/lib/db/schema.ts` and serializes after this batch; do not start it
  while this lane holds schema edits.
- **Follow-ups:** VG-006 (payload and transcript caps) and VG-050 (varlock
  test/build env) stay separate tickets; discoveries become new `grooming`
  tickets, never additions here.
