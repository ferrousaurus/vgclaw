---
kind: spec
ticket: VG-001
verified: 2026-12-21
---

# Add rate limiting and spend caps to /api/chat

**Purpose:** define what VG-001 changes in the chat route — the Redis-backed
rate, spend, and concurrency caps, per-user and admin-modifiable — for
review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-001's plan and executes it. **Verified:** 2026-12-21.

## Decisions recorded 2026-12-21

The developer approved this spec with edits, and both are requirements
below, not proposals: the caps are per-user database values, modifiable per
user by admins, with the stated numbers as defaults; and the limiter fails
closed when Redis itself is unreachable.

## Current behavior

- **The route authorizes, then generates, with nothing in between.** The POST
  handler at `src/routes/api/chat.ts:38` checks access (:41-51; 401 at
  :43-45, 403 at :47-49), parses the body (:51-56, rejecting only malformed
  input), resolves the model (:89-93, VG-002's allowlist), and starts
  generation at :109. No rate-limiting code exists anywhere in `src/` (grep
  re-verified 2026-12-21;
  `docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:25`).
- **Citation drift.** The ticket cited `src/routes/api/chat.ts:31-49` and
  `src/lib/redis/client.ts:4`; VG-002's accepted merge shifted the handler
  region to :38-56 and VG-011's accepted merge replaced the client module
  (`src/lib/redis/client.ts:9-33`).
- **Each accepted request multiplies writes.** The stream persists on every
  changed chunk (`src/lib/chats/stream.ts:4-24`). VG-004 throttles the
  writes; nothing throttles the requests.
- **Cost and usage data exist but are unused.** The OpenRouter adapter
  normalizes per-request usage and cost into `TokenUsage`
  (`node_modules/@tanstack/ai-openrouter/dist/esm/usage.d.ts:25-27` and
  `adapters/cost.d.ts:12-16`), and the chat engine reports per-request
  usage to a middleware `onUsage` hook. Corrected 2026-12-21 after
  execution: this spec first cited an `addUsage` option at
  `node_modules/@tanstack/ai/dist/esm/types.d.ts:1453` — that line is
  `TextCompactOptions.addUsage`, a compaction option, not a chat option.
  Nothing in `src/` consumed usage before this ticket (grep verified).
- **No caps store exists.** The `user` table has no cap columns and the
  schema defines no caps table (`src/lib/db/schema.ts:18-37`, grep verified
  2026-12-21). Admin functions today manage approval and promotion only
  (`src/lib/admin/server.ts:20-76`).

## Required end state

Mirrors `docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:27-36` with
the developer's 2026-12-21 edits:

- **Per-user caps from the database.** Each user's rate, spend, and
  concurrency caps are stored in Postgres (a caps table or user columns —
  the plan picks the shape) and read in the same fresh per-request query as
  `getAccountAccess` (`src/lib/account-access.ts:28-38`), so no extra
  round-trip. A user with no override gets the defaults: 10 requests per
  minute, $5.00 per day on OpenRouter, 2 concurrent streams.
- **Admins set caps per user.** Server functions to view and set a user's
  caps, gated like `requireAdmin` (`src/lib/admin/server.ts:9-18`):
  unauthenticated, unapproved, or non-admin callers receive `forbidden`.
  The management surface joins the existing admin surface (`AdminModal`,
  `src/components/utils/AppHeader.tsx:282-284`). Admins get no special chat
  caps of their own; their caps are set like any user's.
- **Rate limit.** A per-user token bucket in Redis (`INCR` + `EXPIRE`,
  keyed on `access.id`) checked before body parsing, using the caller's own
  rate cap. Keying is on the session user, never the IP. Over the limit:
  HTTP 429, JSON `{"error":"rate_limited"}`, and a `Retry-After` header in
  seconds.
- **Spend cap.** The route accumulates each request's cost from the
  pipeline's `TokenUsage` — the adapter attaches OpenRouter's reported
  cost, and a request with no reported usage counts as $0 — into a per-user
  daily counter in Redis that expires at midnight UTC, evaluated against
  the caller's own spend cap. Over the cap: HTTP 429 with
  `{"error":"daily_spend_cap"}` and `Retry-After` until reset.
- **Concurrency cap.** At most the caller's own concurrency cap in active
  SSE streams, counted with `INCR` when the stream starts and `DECR` in a
  `finally` when it ends, including error paths. Over the cap: HTTP 429
  with `{"error":"concurrent_stream_cap"}`.
- **Redis outage: fail closed.** If the Redis checks themselves fail, the
  request is rejected — HTTP 503 with
  `{"error":"limiter_unavailable"}` — and the failure is logged once (the
  client's error listener already logs the outage,
  `src/lib/redis/client.ts:24-26`). Developer decision 2026-12-21: the
  tighter abuse bound is worth the availability cost during a Redis blip.

## Constraints

- **Check placement.** The limits sit after the access gate
  (`src/routes/api/chat.ts:41-51`) — the key is `access.id` — and before
  body parsing (:51-56), per the ticket.
- **Stream shape unchanged.** Every rejection is a pre-stream JSON response
  like the existing `jsonError` family (`src/routes/api/chat.ts:29-33`). No
  event frames, persistence callbacks, or client parser change
  (vgclaw-chat-streaming invariants).
- **Model-agnostic.** The limiter never inspects the model: VG-048's
  admin-managed catalog will change how models are chosen, and the caps must
  survive it.
- **Schema change, migration rule.** This ticket touches
  `src/lib/db/schema.ts`: the change produces one new `drizzle/` migration
  whose `migration.sql` and `snapshot.json` are generated and committed
  together (`AGENTS.md`). It is the only schema ticket in flight; VG-048,
  which also touches the schema, serializes after the batch.
- **One ticket, one problem.** VG-006 caps payload and transcript size,
  VG-004 throttles persistence, and VG-050 owns the varlock test/build
  environment. None of those land here.

## Verification

Mirrors `docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:33-36` and
`docs/specs/00-priority-9-plus.md` §8:

- **Focused unit tests (new).** Bucket math at the defaults and at a
  per-user override; keying on `access.id` and not the IP; spend
  accumulation and cap rejection, including the no-reported-usage case;
  concurrency `INCR`/`DECR` including the error path; the caps read
  returns defaults when no override exists; the admin cap functions reject
  unauthenticated, unapproved, and non-admin callers. The plan picks the
  Redis double — a test-spy client or a real Redis; the varlock import
  friction is VG-050's to solve, not this lane's.
- **Existing suites.** `src/lib/chats/stream.test.ts` and
  `src/lib/chats/history.test.ts` — the pipeline file changes — plus
  `pnpm build`, because SSE generator types break silently
  (vgclaw-chat-streaming).
- **Migration check.** The new `drizzle/` folder holds `migration.sql` and
  `snapshot.json` together, and the lane commits them together.
- **Runtime check (developer-run; needs the Aspire stack per `AGENTS.md`).**
  With a test account, burst 10 requests and confirm the 11th returns HTTP
  429 with a retry window; confirm the limiter keys on the session user,
  not the IP; confirm an admin-set cap override takes effect on that user's
  next request.
- **Lint and format.** `pnpm lint`; `pnpm exec oxfmt <changed files>`.
