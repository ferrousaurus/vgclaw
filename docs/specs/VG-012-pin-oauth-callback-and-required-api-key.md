---
kind: spec
ticket: VG-012
verified: 2026-12-21
---

# Pin the OAuth callback URL and require the OpenRouter key

**Purpose:** review the plan to replace the dynamic `callbackURL` in the Discord sign-in
with a fixed same-origin path, and to make a missing `OPENROUTER_API_KEY` fail at boot
instead of at first chat.
**Reader:** the developer reviewing this spec, and the session that plans and executes
VG-012. **Verified:** 2026-12-21.

## Current behavior

- `src/components/utils/AuthModal.tsx:15-26` — the sign-in mutation calls
  `authClient.signIn.social({provider: "discord", callbackURL: globalThis.location.href})`;
  the callback is whatever deep URL the user is on (line 19). (Drift: the ticket cites
  lines 15-18; the `callbackURL` argument sits at line 19.)
- `src/lib/auth-client.ts:7-9` — the client sets no `baseURL`, so it targets the current
  origin. The only validation of the callback is better-auth's server-side check against
  `baseURL` (`src/lib/auth.ts:9`), which currently equals the app origin — the ticket's
  "safe only by accident" point.
- Today the dynamic callback has a UX side effect: signing in from a deep team URL
  returns the user to that deep page. The ticket trades this for a predictable, always
  validated callback (its Verification section expects landing on the pinned path).
- `.env.schema:7-8` — `OPENROUTER_API_KEY` is declared `@sensitive` with a
  `sk-or-v1-` type check but without `@required`. Every other operational credential in
  the file is `@required` (REDIS_URL `.env.schema:13-14`, DATABASE_URL
  `.env.schema:24-25`, BETTER_AUTH_SECRET `.env.schema:27-28`, DISCORD_CLIENT_ID
  `.env.schema:34-35`, DISCORD_CLIENT_SECRET `.env.schema:37-38`).
- A missing key surfaces at chat time, not boot: `src/routes/api/chat.ts:181` calls
  `openRouterText(model)` without passing an `apiKey`, and the adapter resolves
  `OPENROUTER_API_KEY` from the environment (`node_modules/@tanstack/ai-openrouter/src/byok.ts:6`).
  The generated types mark it optional (`env.d.ts:8-11`, `OPENROUTER_API_KEY?: string`),
  so the app boots and chat fails later — the ticket's "chat silently broken" symptom.

## Required end state

Mirror of the ticket's Resolution and Verification sections
(`docs/tickets/accepted/12-pin-oauth-callback-and-required-api-key.md`):

1. `callbackURL` is a fixed same-origin path (the ticket suggests `/`) instead of
   `globalThis.location.href` (Resolution, first item; mirrors Verification, first
   bullet: signing in from a deep team URL lands on the pinned path with the session
   intact).
2. `OPENROUTER_API_KEY` is marked `@required` in `.env.schema` (Resolution, second item).
3. `env.d.ts` is refreshed via `pnpm exec varlock codegen` after the schema change
   (Resolution, parenthetical; mirrors Verification, second bullet: `pnpm dev` without
   the key fails at boot with a clear varlock message).
4. The modal's error handling still works: a failed sign-in surfaces
   `DISCORD_SIGN_IN_ERROR` (`src/components/utils/AuthModal.tsx:22-25,77-81`).

## Constraints

- Change only the declaration metadata in `.env.schema` — never values. Do not read or
  print secret values from `.env*` files.
- `env.d.ts` is generated: refresh it with `pnpm exec varlock codegen`; do not hand-edit
  it.
- Do not change the server-side auth config — that is VG-008's scope
  (`src/lib/auth.ts`). This ticket touches only the client call site and the env schema.
- Do not change the modal's submit/retry/error flow beyond the `callbackURL` argument
  (`src/components/utils/AuthModal.tsx:15-31,77-81` stay behaviorally intact).
- Scope limit: one ticket, one problem.

## Verification

- Focused suite: `AuthModal` has no test file today. If the pinned path is extracted as
  an exported constant or helper, add a small suite asserting the sign-in call receives
  it, e.g.
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/AuthModal.test.tsx`
  (create the file if needed; the `--tsconfig tsconfig.app.json` flag is mandatory).
  Otherwise the manual checks below are the proof, as the ticket defines them.
- Lint and format the changed files only:
  `pnpm exec oxlint src/components/utils/AuthModal.tsx` and
  `pnpm exec oxfmt src/components/utils/AuthModal.tsx .env.schema` (oxfmt skips
  `.env.schema` per its ignore config if applicable — run it only on files it accepts).
- Manual runtime checks, mirroring the ticket's Verification section:
  1. Run `pnpm dev` with the key present. Open a deep team URL, click "Continue with
     Discord", complete the flow, and confirm you land on the pinned path with the
     session intact (header shows the signed-in menu).
  2. Remove `OPENROUTER_API_KEY` from the local `.env` (without printing its value) and
     run `pnpm dev`; confirm boot fails with a clear varlock message naming the missing
     variable. Restore the key afterwards.
