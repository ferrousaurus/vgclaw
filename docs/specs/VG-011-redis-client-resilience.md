---
kind: spec
ticket: VG-011
verified: 2026-12-21
---

# Make the Redis client fail fast and observable

**Purpose:** define what VG-011 changes in the shared Redis client and the
constraints the change must respect, for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-011's plan and executes it. **Verified:** 2026-12-21.

## Current behavior

- **The whole module is one line of construction.** `const RedisClient = new
  Redis(ENV.REDIS_URL ?? "")` at `src/lib/redis/client.ts:4` — created at
  import with no options: no error listener, no retry strategy.
- **Empty URL retries forever.** With a missing or empty `REDIS_URL`, ioredis
  retries an invalid connection indefinitely
  (`docs/tickets/accepted/11-redis-client-resilience.md:19`).
- **Errors are unhandled events.** With no `error` listener, connection errors
  surface as unhandled error events, not logs (same source).
- **Every importer is dynamic.** `src/lib/http-cache.ts:233`,
  `src/lib/health.ts:51`, and `src/routes/api/status.ts:53` all `import()` the
  client lazily (grep verified 2026-12-21). Nothing loads it at boot.
- **The probe only pings ready clients.** `probeRedis` throws unless
  `redis.status === "ready"` (`src/lib/health.ts:50-58`, guard at :54-56). The
  comment at :52-53 explains why: ioredis queues commands while connecting or
  reconnecting, so only a ready client is pinged.
- **Lazy import is deliberate.** "Imports stay lazy so health checks start
  even when a service module cannot initialize" (`src/lib/health.ts:43-44`).

## Required end state

Mirrors `docs/tickets/accepted/11-redis-client-resilience.md:25-32` (verification
wording repaired 2026-12-21):

- **Fail fast on a missing or empty URL.** Constructing the client without
  `REDIS_URL` throws a clear error naming the missing variable — no client
  object, no retry loop. Because every importer is dynamic, the throw
  surfaces at first use: the readiness probe reports redis unhealthy
  (`src/lib/health.ts:50-58`) and the http-cache import rejects
  (`src/lib/http-cache.ts:233`). No hang, no silent retry.
- **A logged error handler.** Connection errors are logged through an attached
  `error` listener; they never surface as unhandled events.
- **Bounded retries.** A `retryStrategy` caps reconnect attempts and backoff.
  The exact caps are plan detail; this spec requires bounded and documented.
- **Eager connect stays; lazyConnect is rejected.** This resolves the §11 open
  point in `docs/specs/00-priority-9-plus.md`. With `lazyConnect`, the client
  stays in `wait` status until a command is issued — and the probe refuses
  non-ready clients (`src/lib/health.ts:54-56`), so `/api/status` would report
  redis unhealthy forever while Redis is actually up. Making the probe connect
  explicitly would change `src/lib/health.ts`, outside this ticket's files.
  Eager connect keeps the probe honest: 503 while connecting, 200 once ready.

## Constraints

- **Same export shape.** The module keeps its default-export ioredis client at
  `src/lib/redis/client.ts` — three dynamic importers depend on it
  (`src/lib/http-cache.ts:233`, `src/lib/health.ts:51`,
  `src/routes/api/status.ts:53`).
- **Stay inside the ticket's files.** VG-039 owns the ready-gate bypass
  (`docs/tickets/accepted/39-redis-ready-gate-visibility.md:21`) and VG-040 owns the
  operation timeout (`docs/tickets/defined/40-redis-op-timeout-large-bodies.md:20`).
  Do not pre-implement them.
- **No boot-time import is added.** A process exit at boot would need an eager
  import somewhere, working against the lazy-probe design
  (`src/lib/health.ts:43-44`). The repaired verification wording covers this.

## Verification

Mirrors `docs/tickets/accepted/11-redis-client-resilience.md:31-32` (repaired) and
`docs/specs/00-priority-9-plus.md` §8:

- **Focused test.** A new test proves the fail-fast path: a missing or empty
  URL produces the clear thrown error. The module reads `ENV` at import, so
  the plan picks the mechanics for exercising that — for example a
  child-process import or an injectable factory.
- **Runtime check, no REDIS_URL.** Boot with every other env var supplied:
  the failure is immediate and clear. Readiness reports redis unhealthy with
  the named error; no hang, no retry loop.
- **Runtime check, Redis down mid-run.** Kill Redis while the app runs: the
  error is logged once per reconnect cycle, never thrown as unhandled.
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
