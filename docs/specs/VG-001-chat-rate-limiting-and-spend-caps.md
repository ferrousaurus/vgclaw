---
kind: spec
ticket: VG-001
verified: 2026-12-21
---

# Add rate limiting and spend caps to /api/chat

**Purpose:** define what VG-001 changes in the chat route — the Redis-backed
rate, spend, and concurrency caps, with the policy numbers and open-point
proposals — for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-001's plan and executes it. **Verified:** 2026-12-21.

## Current behavior

- **The route authorizes, then generates, with nothing in between.** The POST
  handler at `src/routes/api/chat.ts:38` checks access (:41-51; 401 at
  :43-45, 403 at :47-49), parses the body (:51-56, rejecting only malformed
  input), resolves the model (:89-93, VG-002's allowlist), and starts
  generation at :109. No rate-limiting code exists anywhere in `src/` (grep
  re-verified 2026-12-21;
  `docs/tickets/01-chat-rate-limiting-and-spend-caps.md:25`).
- **Citation drift.** The ticket cites `src/routes/api/chat.ts:31-49` and
  `src/lib/redis/client.ts:4`. VG-002's accepted merge shifted the handler
  region to :38-56, and VG-011's accepted merge replaced the client module:
  `src/lib/redis/client.ts:9-33` now holds the hardened factory and the
  eager default client.
- **Each accepted request multiplies writes.** The stream persists on every
  changed chunk (`src/lib/chats/stream.ts:4-24`), so unbounded requests are
  unbounded database load. VG-004 throttles the writes; nothing throttles
  the requests.
- **Cost and usage data exist but are unused.** The OpenRouter adapter
  normalizes per-request usage and cost into `TokenUsage`
  (`node_modules/@tanstack/ai-openrouter/dist/esm/usage.d.ts:25-27` and
  `adapters/cost.d.ts:12-16`), and the chat engine exposes an `addUsage`
  hook (`node_modules/@tanstack/ai/dist/esm/types.d.ts:1453`). Nothing in
  `src/` consumes usage today (grep verified).

## Required end state

Mirrors `docs/tickets/01-chat-rate-limiting-and-spend-caps.md:27-36` with
the decision-D4 numbers from `docs/specs/00-priority-9-plus.md` §6, and
proposes answers to that spec's three §11 open points:

- **Rate limit.** A per-user token bucket in Redis (`INCR` + `EXPIRE`,
  keyed on `access.id`) checked after the access gate and before body
  parsing: 10 requests per minute, bucket capacity 10, refill 10 per minute.
  Keying is on the session user, never the IP. Over the limit: HTTP 429,
  JSON `{"error":"rate_limited"}`, and a `Retry-After` header in seconds
  (proposal, §11).
- **Spend cap.** $5.00 per user per day on OpenRouter. The route accumulates
  each request's cost from the pipeline's `TokenUsage` — the adapter
  attaches OpenRouter's reported cost, and a request with no reported usage
  counts as $0 — into a per-user daily counter in Redis that expires at
  midnight UTC. Over the cap: HTTP 429 with
  `{"error":"daily_spend_cap"}` and `Retry-After` until reset (proposal,
  §11).
- **Concurrency cap.** At most 2 active SSE streams per user, counted with
  `INCR` when the stream starts and `DECR` in a `finally` when it ends,
  including error paths. Over the cap: HTTP 429 with
  `{"error":"concurrent_stream_cap"}` (proposal, §11).
- **Redis outage: fail open, logged.** If the Redis checks themselves fail,
  the request proceeds and the failure is logged once. Rationale: users are
  few and manually approved (`AGENTS.md`: new accounts default
  `approved: false`), and a Redis outage is already loudly observable —
  readiness reports unhealthy (`src/lib/health.ts:50-58`) and the client
  logs every connection error (`src/lib/redis/client.ts:24-26`). Fail-closed
  would deny chat to every approved user during any Redis blip. This is the
  proposal to question hardest at review.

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
- **One ticket, one problem.** VG-006 caps payload and transcript size,
  VG-004 throttles persistence, and VG-050 owns the varlock test/build
  environment. None of those land here.
- **No schema changes**, no migrations.

## Verification

Mirrors `docs/tickets/01-chat-rate-limiting-and-spend-caps.md:33-36` and
`docs/specs/00-priority-9-plus.md` §8:

- **Focused unit tests (new).** Bucket math at the D4 numbers; keying on
  `access.id` and not the IP; spend accumulation and cap rejection,
  including the no-reported-usage case; concurrency `INCR`/`DECR` including
  the error path. The plan picks the Redis double — a test-spy client or a
  real Redis; the varlock import friction is VG-050's to solve, not this
  lane's.
- **Existing suites.** `src/lib/chats/stream.test.ts` and
  `src/lib/chats/history.test.ts` — the pipeline file changes — plus
  `pnpm build`, because SSE generator types break silently
  (vgclaw-chat-streaming).
- **Runtime check (developer-run; needs the Aspire stack per `AGENTS.md`).**
  With a test account, burst 10 requests and confirm the 11th returns HTTP
  429 with a retry window; confirm the limiter keys on the session user, not
  the IP.
- **Lint and format.** `pnpm lint`; `pnpm exec oxfmt <changed files>`.
