---
id: VG-051
name: "Give the per-user stream-concurrency lease a TTL or heartbeat"
description: "The VG-001 concurrency counter uses bare INCR/DECR on a Redis key: a process crash or a release that never runs leaves a stale count that blocks the user at their cap until the key is cleared manually. Give the lease a TTL, heartbeat, or per-stream expiry so stale leases expire on their own."
category: infrastructure
severity: low
priority: 3
urgency: 3
effort: S
status: grooming
files:
  - src/lib/chats/limits.ts:82-130
related: [VG-001]
dependencies: []
---

## Description

VG-001's lane landed the concurrency cap as a counter key with `INCR` on
acquire and `DECR` when the stream closes
(`src/lib/chats/limits.ts:82-130`). The plan specified `INCR`/`DECR` only,
so nothing bounds the key's lifetime. If the process crashes mid-stream, or
a release path never runs, the count stays high and the user is blocked at
their own concurrency cap until someone clears the Redis key by hand.

The fix is undecided: a TTL on the counter key renewed by a heartbeat from
the live stream, per-stream lease keys with individual expiry, or another
approach that keeps active streams counted while stale ones expire.

## Acceptance Criteria

Draft criteria — the ticket stays `grooming` until the approach is chosen:

- A killed process's stale lease expires within a bounded window, with no
  manual Redis action.
- An actively streaming user is never expired mid-stream by the mechanism.
- A unit test covers both cases using the stubbed limiter client pattern
  from `src/lib/chats/limits.test.ts`.
