---
ticket: VG-012
title: "Pin the OAuth callback URL and require the OpenRouter key"
---

## Goal

Discord sign-in always redirects to a pinned same-origin path (the app root
`/`) instead of whatever deep URL the user is on — landing there with the
session intact — and a missing `OPENROUTER_API_KEY` fails `pnpm dev` at boot
with a clear varlock message instead of failing chat later. The modal's error
handling still surfaces `DISCORD_SIGN_IN_ERROR`. Mirrors the ticket's
Resolution and Verification sections
(`docs/tickets/accepted/12-pin-oauth-callback-and-required-api-key.md:29-34`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-012-pin-oauth-callback-and-required-api-key.md`; every citation
below was re-opened and still matches:

- `src/components/utils/AuthModal.tsx:15-26` — the sign-in mutation calls
  `authClient.signIn.social({provider: "discord", callbackURL:
  globalThis.location.href})`; the callback is whatever deep URL the user is
  on (line 19).
- `src/lib/auth-client.ts:7-9` — the client sets no `baseURL`, so it targets
  the current origin. The only validation of the callback is better-auth's
  server-side check against `baseURL` (`src/lib/auth.ts:9`), which currently
  equals the app origin — safe only by accident.
- `.env.schema:7-8` — `OPENROUTER_API_KEY` is declared `@sensitive` with a
  `sk-or-v1-` type check but without `@required`. Every other operational
  credential in the file is `@required` (`REDIS_URL` `.env.schema:13-14`,
  `DATABASE_URL` `.env.schema:24-25`, `BETTER_AUTH_SECRET`
  `.env.schema:27-28`, `DISCORD_CLIENT_ID` `.env.schema:34-35`,
  `DISCORD_CLIENT_SECRET` `.env.schema:37-38`).
- A missing key surfaces at chat time, not boot:
  `src/routes/api/chat.ts:181` calls `openRouterText(model)` without passing
  an `apiKey`, and the adapter resolves `OPENROUTER_API_KEY` from the
  environment. The generated types mark it optional
  (`env.d.ts:8-11`, `OPENROUTER_API_KEY?: string`), so the app boots and chat
  fails later.
- The modal's failure path exists and must keep working:
  `DISCORD_SIGN_IN_ERROR` at `src/components/utils/AuthModal.tsx:11`, thrown
  at lines 22-25 and rendered at lines 77-81.

## Implementation steps

1. **Pin the callback** in `src/components/utils/AuthModal.tsx`: add an
   exported constant `DISCORD_SIGN_IN_CALLBACK_URL = "/";` next to
   `DISCORD_SIGN_IN_ERROR` (line 11), with a comment saying it is a pinned
   same-origin path validated server-side against better-auth's `baseURL`
   (whose hardening is VG-008's scope), and pass it as `callbackURL` at line
   19 instead of `globalThis.location.href`. Why `/`: the ticket suggests the
   app root; it always exists and better-auth validates the path server-side.
   The ticket accepts the trade that signing in from a deep team URL now
   lands on `/` instead of returning to that page.
2. **Touch nothing else in the modal** — the submit/retry/error flow
   (`src/components/utils/AuthModal.tsx:15-31,77-81`) stays behaviorally
   intact. Do not touch `src/lib/auth.ts` (VG-008's scope) or
   `src/lib/auth-client.ts`.
3. **Add `src/components/utils/AuthModal.test.tsx`** (node:test, repo
   component-test pattern): assert the exported constant is the same-origin
   root path — it equals `"/"` and is not an absolute URL — so a regression
   back to a dynamic value fails the suite.
4. **Require the key** in `.env.schema`: change line 7's declaration metadata
   only, so it reads `# @required @sensitive @type=string(startsWith=sk-or-v1-)`.
   Never change values; never read or print secret values from `.env*` files.
5. **Refresh the generated types**: run `pnpm exec varlock codegen` so
   `env.d.ts` regenerates with `OPENROUTER_API_KEY: string` (required, not
   optional). Do not hand-edit `env.d.ts`. No source file reads
   `ENV.OPENROUTER_API_KEY` directly (`src/routes/api/chat.ts:181` relies on
   the adapter reading the environment), so no type fallout is expected;
   `pnpm build` proves it.

Settled choice — the test seam: the spec offers a small suite "if the pinned
path is extracted as an exported constant", and this plan extracts it. The
repo's component tests run without module mocking (renderToStaticMarkup plus
pure exports, e.g. `src/components/chat/SuggestionButtons.test.tsx:1-19`), so
asserting the actual sign-in call would require mocking `better-auth/react`;
the constant assertion is what the repo's test style supports, and the
ticket's manual checks remain the behavioral proof.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/AuthModal.test.tsx`
  — the `--tsconfig` flag is mandatory.
- `pnpm lint` — source files changed.
- `pnpm build` — `env.d.ts` is regenerated, so the build graph is affected.
- `pnpm exec oxfmt src/components/utils/AuthModal.tsx src/components/utils/AuthModal.test.tsx`
  — changed files only; run oxfmt only on files it accepts (leave
  `.env.schema` alone).
- Manual runtime checks, mirroring the ticket's Verification section:
  1. Run `pnpm dev` with the key present. Open a deep team URL, click
     "Continue with Discord", complete the flow, and confirm you land on `/`
     with the session intact (header shows the signed-in menu).
  2. Remove `OPENROUTER_API_KEY` from the local `.env` (without printing its
     value) and run `pnpm dev`; confirm boot fails with a clear varlock
     message naming the missing variable. Restore the key afterwards.
  3. Trigger a failed sign-in (e.g. cancel the Discord popup) and confirm the
     modal still shows `DISCORD_SIGN_IN_ERROR` with retry available.

## Rollback and risks

- **Revert**: restore `callbackURL: globalThis.location.href` in
  `AuthModal.tsx`, delete the exported constant and its test, drop `@required`
  from `.env.schema`, and re-run `pnpm exec varlock codegen`. No schema, no
  migrations.
- **Risk: developer machines without the key now fail at boot** — intended
  per the ticket; call it out in the PR so developers add the key to their
  local `.env` (never commit values).
- **Risk: users signing in from deep team URLs land on `/`** — accepted UX
  trade from the ticket; document it in the PR so it is not read as a bug.
- **Follow-ups worth filing as new tickets** (never folded in here): a
  validated allowlist of return paths, only if returning users to deep pages
  is missed after this lands.

## Completion log

Completed on 2026-12-21 in worktree
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-012-pin-oauth-callback-and-required-api-key`
on branch `VG-012-pin-oauth-callback-and-required-api-key`.

### What changed

- **Callback pinned:** added exported `DISCORD_SIGN_IN_CALLBACK_URL = "/"` with
  a comment in `src/components/utils/AuthModal.tsx:12-14`. Line 22 now passes
  it as `callbackURL`; the modal flow is otherwise unchanged.
- **Regression test added:** `src/components/utils/AuthModal.test.tsx` asserts
  the constant equals `"/"` and is not an absolute or protocol-relative URL.
- **Key required:** `.env.schema:7` now reads
  `# @required @sensitive @type=string(startsWith=sk-or-v1-)`; only declaration
  metadata changed.
- **Generated types refreshed:** `pnpm exec varlock codegen` changed
  `env.d.ts:11` to `OPENROUTER_API_KEY: string;`.

### Deviations

- **No plan deviations.** The fresh worktree had no env values, so the first
  `pnpm build` failed on missing varlock variables. I added a gitignored
  `.env.local` with placeholder-only values and did not commit it or copy real
  secrets, then re-ran the build.
- **Manual checks pending** the developer's accept review: Discord sign-in
  landing on `/` from a deep URL, `pnpm dev` failing at boot without
  `OPENROUTER_API_KEY`, and the failed sign-in error with retry. The ticket
  stays `in-progress` for this reason.

### Verification

- **Focused suite passed:** `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/AuthModal.test.tsx`
  — exit 0; 1 test passed.
- **Lint passed:** `pnpm lint` — exit 0.
- **Build passed:** `pnpm build` — exit 0 after adding the gitignored placeholder
  `.env.local`; the first run exited 1 on missing required varlock variables.
- **Format passed:** `pnpm exec oxfmt src/components/utils/AuthModal.tsx src/components/utils/AuthModal.test.tsx`
  — exit 0.
- **Codegen passed:** `pnpm exec varlock codegen` — exit 0.
