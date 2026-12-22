---
id: VG-016
name: "Add single-flight to the HTTP cache to deduplicate concurrent misses"
description: "Concurrent cache misses for the same URL each fetch the full upstream resource (Pikalytics bodies run to ~2 MB), doubling fetch cost exactly when the service is busiest."
category: functionality
severity: medium
priority: 5
urgency: 4
effort: S
status: completed
files:
  - src/lib/http-cache.ts:110-130
related: [VG-039, VG-040]
dependencies: []
---

## Problem

Two simultaneous requests for the same uncached URL — e.g. several tool invocations resolving different references to the same move, or two chat runs hitting Pikalytics — both miss Redis, both fetch, and both `set`. Correctness is fine (last write wins, same key), but the byte/time budget pays twice.

## Resolution

Add an in-process in-flight promise map keyed by `httpCacheKey(...)`: the first miss starts the fetch, later misses await the same promise.

## Verification

- Unit test with two concurrent `fetchCachedHttpResponse` calls on one URL and a counting fake `fetchImpl`: assert a single upstream fetch.
