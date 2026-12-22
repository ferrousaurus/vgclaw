---
ticket: VG-039
title: "Close the Redis not-ready cache bypass window"
---

## Goal

The HTTP cache no longer hard-gates on `redis.status === "ready"`: while the
client is connecting or reconnecting, get and set commands are issued into
ioredis's offline queue with the existing 250 ms bounded wait, and a client
still not ready when the budget elapses falls back to the direct bounded
fetch. Every Redis status transition is logged once, the ready path is
unchanged, and cache failures still never fail the caller. Mirrors the
ticket's Resolution and Verification sections
(`docs/tickets/accepted/39-redis-ready-gate-visibility.md:25-29`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-039-redis-ready-gate-visibility.md`; every citation below was
re-opened and still matches:

- `src/lib/http-cache.ts:166` — the get path reads Redis only when
  `redis.status === "ready"`; any other status falls through to a direct
  bounded fetch (`src/lib/http-cache.ts:191-205`).
- `src/lib/http-cache.ts:237` — the set path writes only when
  `redis.status === "ready"`, inside the cacheability check (gated at line
  237, write at lines 238-252 with the empty catch at 249-251).
- `src/lib/redis/client.ts:14-22` — the shared client sets a `retryStrategy`
  (at most 3 reconnects at 200/400/800 ms, constants at lines 5-7) but leaves
  ioredis's offline queue at its default. Only the `error` event is logged
  (`src/lib/redis/client.ts:24-26`); no status-transition listener exists.
- Net effect: during the initial connect (first requests after boot) and
  every reconnect window, all cacheable requests bypass Redis and hit
  upstream directly. After the 3 reconnect attempts are exhausted,
  `retryStrategy` returns `null` (`src/lib/redis/client.ts:15-21`) and the
  connection ends, so the cache stays bypassed until a successful reconnect
  flips the status back to `ready` — and nothing logs the transitions.
- The 250 ms per-command timeout (`redisOperationTimeoutMs`,
  `src/lib/http-cache.ts:4`, applied in `withRedisTimeout`,
  `src/lib/http-cache.ts:72-90`) already bounds every Redis command, so a
  queued command that never completes within the budget safely falls back to
  the direct fetch.
- Library facts (from the pinned dependency's shipped types,
  `node_modules/ioredis/built/Redis.d.ts`): `RedisStatus = "wait" |
  "reconnecting" | "connecting" | "connect" | "ready" | "close" | "end"`, and
  the client emits each status name as an event (`on(event: RedisStatus,
  ...)`).
- The cache suite already has the seam for this work: a `FakeRedis` with a
  mutable `status` in `src/lib/http-cache.test.ts` (existing "reconnecting"
  cases around lines 270 and 403-410).

## Implementation steps

1. **Add a queueability helper** in `src/lib/http-cache.ts`: export
   `isRedisQueueable(status: string): boolean`, true only for `"connecting"`
   and `"reconnecting"`. Why exactly those two: the spec's end state names
   them as the states where ioredis queues commands; every other non-ready
   state (`wait`, `connect`, `close`, `end`) keeps the direct bounded fetch —
   including `end`, the dead connection after retries are exhausted, which
   does not queue (spec constraint).
2. **Open the get gate** at `src/lib/http-cache.ts:166`:
   `redis.status === "ready" || isRedisQueueable(redis.status)`. For `ready`
   nothing changes; for queueable states the `redis.get` is issued and ioredis
   queues it while the existing `withRedisTimeout` race
   (`src/lib/http-cache.ts:72-90`) bounds the wait at
   `redisOperationTimeoutMs` (250 ms — unchanged; VG-040 owns its sizing). On
   timeout or rejection the existing empty catch (`src/lib/http-cache.ts:186-188`)
   falls back to the direct bounded fetch. The bounded wait composes with the
   existing race — no second, larger budget is introduced.
3. **Open the set gate** at `src/lib/http-cache.ts:237`: the same
   `cacheable && (redis.status === "ready" ||
   isRedisQueueable(redis.status))` change, with the same bounded wait and
   empty-catch fallback (`src/lib/http-cache.ts:249-251`) so cache writes
   never fail the fetched response.
4. **Keep late rejections contained**: in `withRedisTimeout`
   (`src/lib/http-cache.ts:72-90`), attach a no-op catch to the raced
   operation promise so a queued command that rejects after the budget
   elapsed (e.g. Redis dies mid-queue, which also rejects queued commands)
   can never surface as an unhandled rejection. Why: once commands are issued
   during connecting/reconnecting, the loser of the `Promise.race` can settle
   late — cache failures must never escape the caller.
5. **Add status-transition logging** in `src/lib/redis/client.ts`: extract a
   testable `attachStatusLogging(client)` helper that subscribes to the
   ioredis status events `"connecting"`, `"ready"`, `"reconnecting"`, and
   `"end"` (each fires once per transition) and logs `[redis] <status>` —
   `console.info` for `connecting`/`ready`, `console.warn` for
   `reconnecting`/`end`. Once per status change, never per command, and
   never logging `REDIS_URL` or any secret value — the callbacks carry no
   arguments to log. Call it from `createRedisClient` next to the existing
   `error` listener (lines 24-26), and leave the `retryStrategy`, the
   missing-URL guard (lines 10-12), and the error listener untouched. Do not
   change `probeRedis` (`src/routes/api/status.ts:56-64`), which deliberately
   pings only a ready client, and do not add single-flight deduplication
   (VG-016 owns it).
6. **Extend the tests**:
   - `src/lib/http-cache.test.ts` (FakeRedis supports a mutable status):
     (a) status `"connecting"` whose get resolves — the queued get returns a
     cache hit with no upstream fetch; (b) status `"connecting"` whose get
     never settles — the 250 ms budget elapses and the call falls back to the
     direct fetch; (c) a queued get that rejects late produces no unhandled
     rejection and the caller still gets the fetched response.
   - `src/lib/redis/client.test.ts`: attach the logging helper to a fake
     emitter and assert each status event logs exactly once with the status
     name and no URL. (The spec lists the logging case under the cache suite;
     the helper lives in `client.ts`, so its test belongs there — the spec's
     verification runs both suites anyway.)

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts`
  — the `--tsconfig` flag is mandatory.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/redis/client.test.ts`
  — the client suite must pass with the logging helper added.
- `pnpm lint` — source files changed.
- `pnpm build` — new exported helpers must typecheck.
- `pnpm exec oxfmt src/lib/http-cache.ts src/lib/http-cache.test.ts src/lib/redis/client.ts`
  — changed files only.
- Manual runtime check, mirroring the ticket's Verification section (needs a
  real Redis):
  1. Run `pnpm dev` with Postgres up and request the same cacheable resource
     (e.g. the same PokeAPI species) a few times to warm the cache.
  2. Stop the Redis container; issue repeated requests for that resource and
     confirm bounded behavior — each request either waits out the budget and
     falls back to the direct bounded fetch, and reconnect/error logs appear
     without per-request spam.
  3. Start the container again; confirm the cache resumes without a run of
     upstream fetches and that each status transition was logged once
     (`connecting` → `ready`), not per request.

## Rollback and risks

- **Revert**: restore the two ready-gates in `src/lib/http-cache.ts`, remove
  the `withRedisTimeout` no-op catch and the logging helper/listeners in
  `src/lib/redis/client.ts`, and drop the test additions. No schema, no
  migrations, no env changes.
- **Risk: queued-command pile-up during a long outage** — commands issued
  while connecting/reconnecting sit in ioredis's internal queue even though
  the caller stops waiting after 250 ms; under heavy load that grows memory
  until the connection ends and ioredis rejects the queued commands (which
  the no-op catch swallows). If the synthetic-load manual check shows memory
  growth, the fix is command deduplication — VG-016's scope, filed separately,
  not folded in here.
- **Risk: log volume during repeated reconnect cycles** — each reconnect
  attempt is a transition and logs once per attempt (bounded by the 3-attempt
  `retryStrategy`); per-command logging is what must not happen and the
  helper prevents it.
- **Follow-ups worth filing as new tickets** (never folded in here): none new
  — VG-040 owns the 250 ms budget sizing and VG-016 owns single-flight
  deduplication.

## Completion log (2026-12-21)

### What changed

- `src/lib/http-cache.ts`
  - Added `isRedisQueueable(status)`. It returns `true` only for `"connecting"`
    and `"reconnecting"`.
  - Opened both Redis gates (get and set) so `"ready"` and queueable statuses
    use Redis. Every other status still uses the direct bounded fetch.
  - `withRedisTimeout` now keeps a no-op handler on the raced operation through
    `ignoreLateRejection`, so a queued command that fails after the timeout
    cannot become an unhandled rejection.
- `src/lib/redis/client.ts`
  - Added `attachStatusLogging(client)`. It logs `[redis] connecting` and
    `[redis] ready` with `console.info`, and `[redis] reconnecting` and
    `[redis] end` with `console.warn`. The callbacks take no arguments, so they
    never log a URL or secret.
  - `createRedisClient` calls the helper next to the existing `error` listener.
    The `retryStrategy`, missing-URL guard, and error listener are unchanged.
- `src/lib/http-cache.test.ts`
  - Added tests for a queued cache hit while connecting, fallback after the
    250 ms budget, and a late queued rejection with no unhandled rejection.
- `src/lib/redis/client.test.ts`
  - Added a fake emitter test that checks one log line per transition and no
    Redis URL in the output.

### Deviations and why

- Worktree creation: `opencode.worktree_create` created a worktree in the wrong
  repository (`vgclaw-opencode`) at
  `/Users/jordanrust/.local/share/opencode/worktree/ff5d07/VG-039-redis-ready-gate-visibility`.
  The lane was created from the main `vgclaw` repository instead at
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-039-redis-ready-gate-visibility`
  on branch `VG-039-redis-ready-gate-visibility`, and the session moved there.
  The mistaken `vgclaw-opencode` worktree was left in place and still needs
  cleanup.
- Existing tests at `src/lib/http-cache.test.ts` lines 270 and 410 used
  `"reconnecting"` as the non-queueable status. That status is now queueable by
  design. Both tests now use `"end"` to keep checking the non-queueable
  fallback.
- The late-rejection guard uses a small async helper instead of an inline
  `.catch()` because the lint rule `promise/prefer-await-to-then` rejects
  promise chaining.
- `pnpm exec oxfmt` also ran on `src/lib/redis/client.test.ts`. The plan's
  format command lists only the other three changed files, but `client.test.ts`
  is also changed and needs formatting.
- `pnpm build` first failed with exit 1 because a fresh worktree has no `.env`
  and varlock rejected the empty required values. The build then passed with
  dummy non-secret env values for the required names. No value from the main
  checkout `.env*` files was read, copied, or printed.
- The manual runtime check used `pnpm vite:dev --port 5181` instead of
  `pnpm dev`. The main checkout's Aspire app already holds port 5173 and the
  Aspire dashboard. The check still ran this worktree's real Vite app against
  real Redis and Postgres containers.

### Verification evidence

All commands ran inside the worktree.

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/http-cache.test.ts`
  — exit 0 (7 tests passed).
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/redis/client.test.ts`
  — exit 0 (3 tests passed).
- `pnpm lint` — exit 0.
- `pnpm build` — exit 1 on the first run because required env values were
  missing in the fresh worktree. Re-ran with dummy non-secret values:
  `REDIS_URL=redis://127.0.0.1:6379 DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres BETTER_AUTH_SECRET=0123456789abcdef0123456789abcdef0123456789abcdef BETTER_AUTH_URL=http://localhost:5173 DISCORD_CLIENT_ID=000000000000000000 DISCORD_CLIENT_SECRET=dummy pnpm build`
  — exit 0.
- `pnpm exec oxfmt src/lib/http-cache.ts src/lib/http-cache.test.ts src/lib/redis/client.ts`
  — exit 0. Also ran `pnpm exec oxfmt src/lib/redis/client.test.ts` — exit 0.
- Manual runtime check — passed.
  - Started throwaway Redis (`redis:8.10`, `127.0.0.1:16379`) and Postgres
    (`postgres:18.6`, `127.0.0.1:15433`). Started `pnpm vite:dev --port 5181`
    with dummy non-secret env values.
  - Warm-up: requested `/api/v2/pokemon-species/6/` three times. Requests took
    50–53 ms. Redis held one cache key with TTL 604800 s. Redis keyspace hits
    were 3.
  - Outage: stopped the Redis container, then sent 3 concurrent requests for
    the same resource. All three returned status 200 with the 72441-byte body
    and took 618–625 ms, within the bounded wait. Logs showed each reconnect
    attempt once (`reconnecting`, `connecting`, connection error) and no extra
    log per request.
  - Restart: started the Redis container again before the reconnect attempts
    ran out. Logs showed the recovery transitions once (`connecting`, `ready`).
  - Cache resume: three more requests took 40–77 ms. Redis keyspace hits rose
    from 3 to 6, the cache key was still present, and the Redis log line count
    stayed at 11. The cache resumed without a run of upstream fetches.
  - Cleaned up the throwaway containers and stopped the Vite process.
