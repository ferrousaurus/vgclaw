---
kind: spec
ticket: VG-039
verified: 2026-12-21
---

# Close the Redis not-ready cache bypass window

**Purpose:** review the plan to stop the HTTP cache from skipping Redis during cold
start and reconnect windows, and to make Redis status transitions observable in logs.
**Reader:** the developer reviewing this spec, and the session that plans and executes
VG-039. **Verified:** 2026-12-21.

## Current behavior

- `src/lib/http-cache.ts:166` — the get path reads Redis only when
  `redis.status === "ready"`; any other status falls through to a direct bounded fetch
  (`src/lib/http-cache.ts:191-205`). (Drift: the ticket cites line 149; the ready gate is
  now at line 166.)
- `src/lib/http-cache.ts:237` — the set path writes only when
  `redis.status === "ready"`, inside the cacheability check. (Drift: the ticket cites
  line 212; the gate is now at line 237.)
- `src/lib/redis/client.ts:14-22` — the shared client sets a `retryStrategy` (at most 3
  reconnects at 200/400/800 ms, constants at lines 5-7) but leaves ioredis's offline
  queue at its default. ioredis queues commands issued while connecting or
  reconnecting — the same fact the readiness probe records in its comment
  (`src/routes/api/status.ts:58-63`). No status-transition listener exists; only the
  `error` event is logged (`src/lib/redis/client.ts:24-26`).
  (Drift: the ticket cites `src/lib/redis/client.ts:4` as "the entire module"; VG-011 has
  since landed — status `accepted` — adding the missing-URL guard (lines 10-12), retry
  caps, and error logging; the module now spans lines 1-33.)
- Net effect, matching the ticket's Problem: during the initial connect (first requests
  after boot) and every reconnect window, all cacheable requests bypass Redis and hit
  upstream directly. After the 3 reconnect attempts are exhausted,
  `retryStrategy` returns `null` (`src/lib/redis/client.ts:15-21`) and the connection
  ends, so the cache stays bypassed until a successful reconnect flips the status back
  to `ready` — and nothing logs the transitions.
- The 250 ms per-command timeout (`src/lib/http-cache.ts:4`, applied in
  `withRedisTimeout`, `src/lib/http-cache.ts:72-90`) already bounds every Redis
  command, so a queued command that never completes within the budget safely falls back
  to the direct fetch.

## Required end state

Mirror of the ticket's Resolution and Verification sections
(`docs/tickets/accepted/39-redis-ready-gate-visibility.md`):

1. The cache no longer hard-gates on `status === "ready"`: while the connection is
   being established (ioredis `connecting`/`reconnecting`), get and set commands are
   allowed to queue (ioredis offline-queue semantics) with a bounded wait; a client
   still not ready when the budget elapses falls back to the direct bounded fetch
   (Resolution, first half; mirrors the Problem's "ioredis would queue commands" note).
2. Redis status transitions (e.g. `connecting` → `ready`, `ready` → `reconnecting`,
   `end`) are logged once per transition, so degradation and recovery are observable
   without correlating traffic patterns (Resolution, second half).
3. The healthy path is unchanged: when the client is ready, get/set hit Redis first with
   the existing per-command timeout (`src/lib/http-cache.ts:166-189,237-252`).
4. Cache failures still never fail the caller — the empty-catch fallbacks stay
   (`src/lib/http-cache.ts:186-188,249-251`).
5. Under synthetic load, a Redis restart causes no storm of upstream fetches, and each
   transition is logged once (ticket Verification).

## Constraints

- Keep the direct bounded fetch fallback intact for every non-queueable state —
  including a dead connection after retries are exhausted (ioredis `end` status does not
  queue; the fallback path at `src/lib/http-cache.ts:191-205` covers it).
- Do not change the readiness probe: `probeRedis` deliberately pings only a ready client
  so it cannot sit in the offline queue (`src/routes/api/status.ts:56-64`). This ticket
  changes the cache path only.
- Do not change the 250 ms `redisOperationTimeoutMs` budget — VG-040 owns that sizing.
- Do not add single-flight deduplication here — VG-016 owns it, even though the
  cold-start window invites it.
- Transition logging must be once per status change (not per command), and must never
  log `REDIS_URL` or any secret value.
- The bounded wait should compose with the existing `withRedisTimeout` race
  (`src/lib/http-cache.ts:72-90`) rather than introduce a second, larger unbounded wait.
- Scope limit: one ticket, one problem.

## Verification

- Extend `src/lib/http-cache.test.ts` with fake-redis cases mirroring the end state:
  (a) status `connecting` that resolves — the queued get returns a cache hit with no
  upstream fetch; (b) status stuck non-ready beyond the bounded wait — the call falls
  back to the direct fetch; (c) each status transition logs exactly once. Run:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts`
- Run the client suite unchanged:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/redis/client.test.ts`
- Lint and format the changed files only:
  `pnpm exec oxlint src/lib/http-cache.ts src/lib/http-cache.test.ts src/lib/redis/client.ts`
  and `pnpm exec oxfmt src/lib/http-cache.ts src/lib/http-cache.test.ts src/lib/redis/client.ts`.
- Manual runtime check, mirroring the ticket's Verification section: with `pnpm dev`
  running and Postgres up, stop the Redis container, issue repeated requests for the
  same cacheable resource (e.g. the same PokeAPI species), and confirm bounded behavior
  plus reconnect/error logs. Start the container again and confirm the cache resumes
  (no run of upstream fetches) and that each status transition was logged once, not per
  request.
