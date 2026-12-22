---
ticket: VG-011
title: "Make the Redis client fail fast and observable"
---

## Goal

The shared Redis client fails fast on a missing or empty `REDIS_URL` with a
clear named error, logs connection errors through an `error` listener, and
bounds reconnection with a `retryStrategy`; eager connect stays (no
`lazyConnect`). Mirrors the approved spec
`docs/specs/VG-011-redis-client-resilience.md` and the ticket's verification
at `docs/tickets/accepted/11-redis-client-resilience.md:31-32` (wording repaired
2026-12-21).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-011-redis-client-resilience.md`: the module is one
construction line, `new Redis(ENV.REDIS_URL ?? "")` at
`src/lib/redis/client.ts:4` — no options, no error listener, no retry caps;
every importer loads it dynamically
(`src/lib/http-cache.ts:233`, `src/lib/health.ts:51`,
`src/routes/api/status.ts:53`); the readiness probe only pings ready clients
(`src/lib/health.ts:50-58`, guard at :54-56).

## Implementation steps

1. **Extract a testable factory** in `src/lib/redis/client.ts`: export a
   named `createRedisClient(url: string | undefined)` that throws a clear
   error naming `REDIS_URL` when the url is missing or empty, and otherwise
   constructs the client with the hardening below. The module's default
   export stays `createRedisClient(ENV.REDIS_URL)` — the three dynamic
   importers see the same shape.
2. **Attach a logged `error` listener** in the factory: connection errors
   are logged once per event, never unhandled.
3. **Bound reconnection** with a `retryStrategy`: propose at most 3 retries
   with exponential backoff starting at 200 ms, capped at 1 s; returning
   `null` after the cap stops the loop. The implementer may tune the numbers
   within bounded and documented.
4. **No `lazyConnect`** (spec decision): with lazy connect the client stays
   in `wait` and the probe at `src/lib/health.ts:54-56` would report redis
   unhealthy forever while Redis is up. Eager connect keeps the probe honest.
5. **Stay inside the ticket's files.** Only `src/lib/redis/client.ts` and a
   new test change. VG-039 owns the ready-gate bypass and VG-040 owns the
   operation timeout (`docs/tickets/accepted/39-redis-ready-gate-visibility.md:21`,
   `docs/tickets/defined/40-redis-op-timeout-large-bodies.md:20`) — do not
   pre-implement them.
6. **Add the focused test.** A new `src/lib/redis/client.test.ts` sets a
   dummy `REDIS_URL` in `process.env` before dynamically importing the
   module: the eager default construction must succeed for the import to
   run, and its background connection attempts give up within the retry
   caps — expected stderr noise, not a failure. The test then proves the
   fail-fast path directly: `createRedisClient(undefined)` and
   `createRedisClient("")` throw the clear named error, and
   `createRedisClient("redis://…")` constructs without throwing.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/redis/client.test.ts`
  — the `--tsconfig` flag is mandatory.
- `pnpm lint` — source changed.
- `pnpm exec oxfmt <changed files>`.
- Manual runtime checks, run by the developer (they need a real
  environment; recorded as pending in the completion log):
  - Boot with every env var except `REDIS_URL`: the failure is immediate
    and clear — readiness reports redis unhealthy with the named error; no
    hang, no retry loop.
  - Kill Redis mid-run: the error is logged once per reconnect cycle, never
    thrown as unhandled.

## Rollback and risks

- **Revert** is restoring `src/lib/redis/client.ts` and deleting the test.
  No schema, no migrations, no importer changes.
- **Risk: retry caps too tight** for slow Redis restarts — the caps are one
  constant each; tuning is a one-line edit.
- **Follow-ups:** VG-039 and VG-040 already cover the adjacent client work;
  anything else discovered becomes a new `grooming` ticket.

## Completion log

Date: 2026-12-21. Branch: `VG-011-redis-client-resilience`.

### What changed

- `src/lib/redis/client.ts`: added the named export
  `createRedisClient(url: string | undefined)`. It throws an `Error` that
  names `REDIS_URL` when the URL is missing, empty, or only spaces. It attaches
  an `error` listener that logs each connection error once through
  `console.error`. It sets a `retryStrategy` that allows at most 3 reconnects,
  with delays of 200 ms, 400 ms, and 800 ms (doubling from 200 ms, capped at
  1000 ms), then returns `null` to stop the loop. The default export is still
  the eagerly connected client built from `ENV.REDIS_URL`; `lazyConnect` is
  not used. The three dynamic importers were not changed.
- `src/lib/redis/client.test.ts`: new focused test. It sets a dummy
  `REDIS_URL` and imports the module dynamically, then checks that
  `createRedisClient(undefined)`, `createRedisClient("")`, and
  `createRedisClient("   ")` throw an error whose message names `REDIS_URL`,
  and that `createRedisClient("redis://127.0.0.1:6399")` builds a client
  without throwing.

### Deviations

- The test also seeds a small pre-resolved varlock env blob
  (`process.env.__VARLOCK_ENV`) with the same dummy URL next to
  `process.env.REDIS_URL`. The module reads `ENV.REDIS_URL` at import. Under
  `tsx` there is no Vite plugin and no loaded env, so reading `ENV` throws
  "varlock ENV not initialized" before the client can be built. The blob gives
  varlock the same dummy value so the import runs the real module code. This is
  test-only setup and does not change runtime behavior.
- The retry numbers are the ones suggested in the plan: at most 3 retries,
  200 ms start delay, 1 s cap. With three retries the delays are 200 ms,
  400 ms, and 800 ms.

### Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/redis/client.test.ts`
  — exit 0. 2 tests passed, 0 failed. Expected stderr shows four connection
  errors (the first try plus three retries) from the dummy port, each logged
  once and never as an unhandled error.
- `pnpm lint` — exit 0.
- `pnpm exec oxfmt src/lib/redis/client.ts src/lib/redis/client.test.ts docs/tickets/accepted/11-redis-client-resilience.md docs/plans/VG-011-redis-client-resilience.md`
  — exit 0.

### Pending manual checks

These need a real environment and are left for the developer:

- Boot with every env var except `REDIS_URL`: the failure is immediate and
  clear. Readiness reports redis unhealthy with the named error. There is no
  hang and no retry loop.
- Kill Redis mid-run: the error is logged once per reconnect cycle and is
  never thrown as an unhandled error.
