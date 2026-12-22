---
id: VG-039
name: "Close the Redis not-ready cache bypass window"
description: "The HTTP cache skips Redis whenever the client is not already 'ready', including the cold-start connecting phase and any reconnect window — upstream is hammered exactly then, and nothing records the transition."
category: infrastructure
severity: low
priority: 3
urgency: 4
effort: S
status: completed
files:
  - src/lib/http-cache.ts:149
  - src/lib/http-cache.ts:212
  - src/lib/redis/client.ts:4
related: [VG-011, VG-040, VG-016]
dependencies: []
---

## Problem

`if (redis.status === "ready")` gates both get and set. During initial connect (first requests after boot) and every reconnect window, all cacheable requests bypass Redis and hit upstream directly. ioredis would queue commands, but nothing surfaces the state, so a downed Redis is invisible beyond traffic patterns.

## Resolution

Allow commands to queue during connect (ioredis offline-queue semantics with a bounded wait), and log Redis status transitions so degradation is observable.

## Verification

- Restart Redis while under synthetic load: confirm the cache resumes without a storm of upstream fetches and the transition is logged once.
