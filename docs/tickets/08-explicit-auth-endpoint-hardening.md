---
id: VG-008
name: "Set explicit better-auth hardening instead of relying on defaults"
description: "Auth endpoint rate limiting, trusted origins, and cookie/session options are all left to better-auth library defaults, which are disabled in development — and the primary dev loop signs in with real Discord credentials."
category: security
severity: medium
priority: 6
urgency: 5
effort: S
status: completed
files:
  - src/lib/auth.ts:8-56
  - src/routes/api/auth/$.ts:7-8
related: [VG-012]
dependencies: []
---

## Problem

`auth.ts` configures no `rateLimit`, `trustedOrigins`, or session/cookie options, and the route passes requests through raw to `auth.handler`. Better-auth's production defaults are reasonable, but they are disabled in dev (the repo's `pnpm dev` loop uses real Discord credentials), and defaults can silently change across library upgrades.

## Evidence

- `src/lib/auth.ts:8-56` — no `rateLimit`/`trustedOrigins`/cookie keys present.
- `src/routes/api/auth/$.ts:7-8` — raw pass-through handlers.

## Resolution

Set explicitly: `rateLimit` (lower window/max on OAuth callback paths), `trustedOrigins: [ENV.BETTER_AUTH_URL]`, and explicit session/cookie flags (httpOnly, secure, sameSite).

## Verification

- Dev server: confirm a non-GET auth request from a foreign origin is rejected.
- Confirm sign-in still works from the app origin in dev and prod builds.
