---
id: VG-011
name: "Make the Redis client fail fast and observable"
description: "The shared Redis client is created at module import with no error listener, no retry caps, and a degenerate empty-URL fallback that retries forever. Connection failures are silent."
category: infrastructure
severity: low
priority: 3
urgency: 2
effort: S
status: completed
files:
  - src/lib/redis/client.ts:4
related: [VG-039, VG-040]
dependencies: []
---

## Problem

`new Redis(ENV.REDIS_URL ?? "")` — if the URL is ever blank (e.g. `pnpm vite:dev` without the env), ioredis retries an invalid connection indefinitely; there is no `error` listener, so connection errors surface as unhandled events; retry behavior is untuned.

## Evidence

- `src/lib/redis/client.ts:4` — the entire module.

## Resolution

Fail fast on a missing/empty URL, attach a logged `error` handler, and set `retryStrategy` caps. Consider `lazyConnect` so the health probe (which requires `status === "ready"`) reports honestly at boot.

## Verification

- Boot without `REDIS_URL`: the client fails immediately with a clear error naming the missing variable — no hang, no silent retry loop. Every importer loads the client dynamically (src/lib/http-cache.ts:233, src/lib/health.ts:51, src/routes/api/status.ts:53), so the error surfaces at first use and in the readiness probe, not as a process exit at boot.
- Kill Redis mid-run: the error is logged once per reconnect cycle, not thrown as unhandled.
