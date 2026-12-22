---
id: VG-040
name: "Right-size the Redis operation timeout for large cached bodies"
description: "The 250ms per-command timeout is too small for multi-hundred-KB to 2MB cached bodies, so every such get/set times out and the cache silently degrades to a full fetch on each request for those entries."
category: infrastructure
severity: low
priority: 3
urgency: 4
effort: M
status: defined
files:
  - src/lib/http-cache.ts:4
  - src/lib/http-cache.ts:79
related: [VG-011, VG-039, VG-016]
dependencies: []
---

## Problem

`redisOperationTimeoutMs = 250` applies uniformly. A ~2 MB Pikalytics HTML string (or a large PokeAPI body) over a local Redis routinely exceeds it, landing in the empty catch and falling back to a direct fetch — the largest, most valuable entries are effectively never cached. The test suite exercises the timeout path but not this production sizing mismatch.

## Resolution

Raise the budget for large keys (size-aware timeout), or store large entries compressed (gzip) or chunked so commands stay fast.

## Verification

- Cache a 2 MB synthetic body and confirm the get path returns from Redis within the new budget (log timing); confirm repeated requests do not re-fetch upstream.
