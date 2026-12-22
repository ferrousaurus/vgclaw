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
`adapters/cost.d.ts:12-16`) and the engine reports per-request usage to a
middleware `onUsage` hook (corrected 2026-12-21: this plan first cited an
`addUsage` option at `node_modules/@tanstack/ai/dist/esm/types.d.ts:1453`,
which is `TextCompactOptions.addUsage`, a compaction option), but nothing
in `src/` consumed usage.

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
   middleware `onUsage` to accumulate each request's reported cost
   (unreported counts as $0) into the daily counter.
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

## Completion log

Executed 2026-12-21 on branch `VG-001-chat-rate-limiting-and-spend-caps`.

### What changed

- Added the `user_chat_caps` table to `src/lib/db/schema.ts`. It is keyed on `user_id` with a cascade foreign key to `user`, and stores `rate_per_minute`, `daily_spend_cap_cents` (integer cents), `max_concurrent_streams`, and timestamps. The defaults are 10 requests per minute, 500 cents ($5.00) per day, and 2 concurrent streams.
- Generated migration `drizzle/20261221172135_futuristic_morlocks/` with `pnpm db:generate` and a non-secret placeholder `DATABASE_URL`. The folder holds `migration.sql` and `snapshot.json`, and the lane commit contains both.
- Added `src/lib/chats/caps.ts` for the shared cap type, defaults, cap resolution for missing overrides, and dollar-to-cent helpers that use integer math.
- Extended `src/lib/account-access.ts`: the per-request query left-joins `user_chat_caps` and returns `chatCaps` on `AccountAccess`, with defaults applied when no override row exists. Existing callers are unchanged.
- Added `src/lib/chats/limits.ts` with the Redis limiter:
  - `checkChatRateLimit` uses `INCR` and `EXPIRE` with a 60-second window, keyed on the user id, and returns the `Retry-After` value when over the limit.
  - `acquireChatStream` uses `INCR` on acquire and `DECR` on release, restores the count immediately when over the cap, and returns an idempotent lease. `releaseStreamSlotOnClose` runs the release in a `finally` for completion, error, and early-stop paths.
  - `checkChatSpend` and `recordChatSpend` use a UTC-day per-user counter that expires at midnight UTC. `reportedCostCents` converts the provider's USD cost to integer cents; missing usage counts as $0 and makes no Redis write.
  - Every Redis command failure throws `LimiterUnavailable`.
- Wired `src/routes/api/chat.ts`: the rate, concurrency, and spend checks run after the access gate and before body parsing. Rate rejection returns 429 `rate_limited` with `Retry-After`; concurrency rejection returns 429 `concurrent_stream_cap`; spend rejection returns 429 `daily_spend_cap` with `Retry-After`; a limiter failure returns 503 `limiter_unavailable`. The stream wrapper releases the concurrency lease in a `finally`, and early returns release it too. The chat middleware records reported usage cost into the daily counter. All rejections are pre-stream JSON responses; no event frames, persistence callbacks, or client parser changed.
- Added admin server functions `getUserChatCaps` (lookup by exact Discord username, like `promoteUser`) and `setUserChatCaps` (sets the three caps by user id) in `src/lib/admin/server.ts`. Both use the `requireAdmin` gate, so unauthenticated, unapproved, and non-admin callers get `forbidden`. The handler logic and gate check live in `src/lib/admin/chat-caps.ts` so the gate can be tested without a database.
- Added a `CHAT CAPS` section to `AdminModal` (`src/components/utils/AdminModal.tsx` and its CSS): load a user's caps by Discord username, edit requests per minute, daily spend in USD, and concurrent streams, then save. Admins have the same caps as other users.
- Added tests:
  - `src/lib/chats/limits.test.ts`: defaults and per-user override bucket math, user-id-only keys, concurrency INCR/DECR including error and early-stop paths, spend accumulation and cap rejection, no-reported-usage handling, integer-cent parsing, and `LimiterUnavailable` for each Redis command failure. It seeds varlock the same way as `src/lib/redis/client.test.ts`.
  - `src/lib/admin/chat-caps.test.ts`: both cap functions reject unauthenticated, unapproved, unapproved-admin, and approved non-admin callers without touching storage; also covers admin success, defaults, overrides, ambiguous handles, and missing users.
  - `src/lib/db/schema.test.ts`: checks the `user_chat_caps` integer columns and that the migration folder holds `migration.sql` and `snapshot.json` together.
- Updated the ticket status in `docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md` from `defined` to `in-progress`, then to `completed`.

### Deviations

- The plan cited the engine's `addUsage` hook at `node_modules/@tanstack/ai/dist/esm/types.d.ts:1453`. That line is `TextCompactOptions.addUsage` (for compaction), not a `chat()` option. The route instead uses the chat engine's middleware `onUsage` hook, which reports each model iteration's `TokenUsage` (including provider-reported cost) and is the available engine hook that keeps the stream shape unchanged.
- Moved cap types, defaults, and dollar/cent parsing into `src/lib/chats/caps.ts` so server code, schema, and the admin UI share one source without pulling Redis or varlock into the client bundle.
- Added `src/lib/admin/chat-caps.ts` as a pure handler module with an injected admin gate and storage interface. `src/lib/admin/server.ts` binds it to `requireAdmin` and Postgres.
- A Redis failure while releasing a stream lease or recording spend after the reply has started does not replace the delivered stream; the Redis client error listener logs the outage. Pre-stream limiter failures still return 503 `limiter_unavailable`.

### Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/limits.test.ts src/lib/db/schema.test.ts src/lib/chats/stream.test.ts src/lib/chats/history.test.ts src/lib/admin/chat-caps.test.ts` — exit 0; 36 tests passed, 0 failed.
- `pnpm lint` — exit 0.
- `pnpm build` with non-secret placeholder values for `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET` — exit 0. The first run failed on a test type error (TS2559); the type cast was fixed in the lane and the build re-ran with exit 0.
- `pnpm exec oxfmt src/components/utils/AdminModal.module.css src/components/utils/AdminModal.tsx src/lib/account-access.ts src/lib/admin/chat-caps.test.ts src/lib/admin/chat-caps.ts src/lib/admin/server.ts src/lib/chats/caps.ts src/lib/chats/limits.test.ts src/lib/chats/limits.ts src/lib/db/schema.test.ts src/lib/db/schema.ts src/routes/api/chat.ts docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md` — exit 0.
- Migration check: `drizzle/20261221172135_futuristic_morlocks/` contains both `migration.sql` and `snapshot.json`, and both files are in the lane commit.
- Runtime checks are pending developer run with the Aspire stack: burst 10 requests and confirm the 11th returns 429 with a retry window; confirm keying on the session user, not the IP; confirm an admin-set cap override takes effect on that user's next request. These were not attempted in this lane.
