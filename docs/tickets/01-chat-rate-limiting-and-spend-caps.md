---
id: VG-001
name: "Add rate limiting and spend caps to /api/chat"
description: "The paid OpenRouter chat endpoint has no per-user rate limit, spend cap, or concurrency cap. Any approved user can fire unbounded concurrent LLM generations on the shared API key."
category: security
severity: high
priority: 10
urgency: 9
effort: M
status: completed
files:
  - src/routes/api/chat.ts:38-56
  - src/lib/redis/client.ts:9-33
related: [VG-002, VG-004, VG-006]
dependencies: []
---

## Problem

After a single `getAccountAccess` approval check, every POST to `/api/chat` goes straight to `chat({ adapter: openRouterText(model), ... })`. No rate-limiting code exists anywhere in `src/` (grep-verified). Better-auth's built-in rate limiter covers only `/api/auth/$` endpoints, not this route. Each accepted request also triggers per-chunk Postgres writes via `persistChatStream` (see VG-004), so abuse multiplies.

## Evidence

- `src/routes/api/chat.ts:38-56` — auth + parse, then straight to generation.
- No `rate`, `limit`, or `bucket` usage anywhere in `src/`.

## Resolution

1. Add a per-user token bucket in Redis (`INCR` + `EXPIRE`) keyed on `access.id`, checked before any body parsing.
2. Enforce a per-user daily (or monthly) OpenRouter spend cap.
3. Enforce a concurrent-streams-per-user cap (count active SSE streams).

## Verification

- With a test account, burst N requests and confirm N+1 returns HTTP 429 with a retry window.
- Confirm the limiter keys on the session user, not the IP.
