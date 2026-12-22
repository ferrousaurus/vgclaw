---
id: VG-012
name: "Pin the OAuth callback URL and require the OpenRouter key"
description: "Sign-in uses window.location.href as the OAuth callback (safe only by accident of better-auth's default origin check), and OPENROUTER_API_KEY is optional in .env.schema, so the app can boot with chat silently broken."
category: security
severity: low
priority: 3
urgency: 4
effort: S
status: in-progress
files:
  - src/components/utils/AuthModal.tsx:14-22
  - .env.schema:7-8
related: [VG-008]
dependencies: []
---

## Problem

`callbackURL: window.location.href` relies entirely on better-auth's default validation against `baseURL`/trusted origins, which currently equals the app origin. Separately, `OPENROUTER_API_KEY` is not `@required`, so a missing key surfaces later as opaque upstream auth errors from the chat endpoint instead of a clear startup failure.

## Evidence

- `src/components/utils/AuthModal.tsx:15-18` — `callbackURL: window.location.href`.
- `.env.schema:7-8` — `OPENROUTER_API_KEY` lacks `@required`.

## Resolution

Pass a fixed same-origin path (e.g. `/`) as `callbackURL`, and mark `OPENROUTER_API_KEY` `@required` in `.env.schema` (then run `pnpm exec varlock codegen` to refresh `env.d.ts`).

## Verification

- Sign in from a deep team URL and confirm you land on the pinned path with the session intact.
- `pnpm dev` without the key fails at boot with a clear varlock message.
- Pending the developer's accept review: manual Discord sign-in from a deep URL, boot failure without the key, and the failed sign-in error with retry.
