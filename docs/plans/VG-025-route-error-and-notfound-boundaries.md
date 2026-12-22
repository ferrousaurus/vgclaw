---
ticket: VG-025
title: "Add themed route-level error and not-found boundaries"
---

## Goal

A render-time throw anywhere under the router lands on a themed error screen with a retry/reload action and a link back to `/teams`. A URL that matches no route lands on a themed not-found screen styled like the "ACCESS DENIED" dialogue. The chat transcript's `JSON.parse` can no longer crash the page; on failure the UI shows a visible "chat could not be loaded" state instead. (Mirrors the spec's Required end state and the ticket's Resolution.)

## Current behavior

- **No route declares a boundary.** The root route defines only a `loader`, `head`, and `component` (`src/routes/__root.tsx:10-30`). A repo-wide search finds no `errorComponent`, `notFoundComponent`, or `notFound()` call anywhere under `src/`, so TanStack's generic fallbacks are the live defaults for both render-time throws and unmatched URLs.
- **The transcript parse throws during render.** `JSON.parse(chat.messagesJson)` sits inside `toTeamChatDetail` (`src/components/chat/TeamChats.tsx:46-53`, parse at line 51), which the `activeChat` memo calls on the cached detail during render (`src/components/chat/TeamChats.tsx:327-330`). Malformed cached JSON throws synchronously and lands on the generic error fallback.
- **The loader path cannot throw.** `/teams/$teamId` swallows prefetch failures with `.catch(noop)` (`src/routes/teams/$teamId.tsx:254-261`), so a failed team fetch never reaches the router as an error.
- **A non-UUID team id is already themed.** `getTeam` returns `{ status: "forbidden" }` for malformed ids (`src/lib/teams/server.ts:151-153`, guard at `:68-75`), and `TeamPage` renders the themed "ACCESS DENIED" dialogue (`src/routes/teams/$teamId.tsx:71-83`). The ticket's generic-not-found claim for `/teams/not-a-uuid` is stale; that step already passes today.
- **Themed patterns exist to copy.** Query-error and loading dialogues use `common.dialogueBox`, `dialogueTitle`, `dialogueBody`, and `pokeballSocket` (`src/routes/teams/$teamId.tsx:26-55`). The account-status screen is the full-page themed reference: `common.stage`, `common.frame`, `common.topBar`, and a `Paper` styled with `--ui-*` variables (`src/components/utils/Root.tsx:174-205`). The open-failure path in `TeamChats` is the visible-failure-with-retry reference (`src/components/chat/TeamChats.tsx:104-119`, retry wiring at line 437).
- **The root component owns the document shell.** `RootComponent` renders `<html>` with the `data-theme` attribute, the `AppShell` header, and `Providers` (`src/components/utils/Root.tsx:208-231`).

**Committed decisions (developer can veto at plan review):**

- **The notFoundComponent goes on the root route.** The `$teamId` route has nothing to catch today (see Current behavior), and unmatched URLs are the live gap. Once this plan lands, it supersedes the scope of grooming ticket VG-065 (`docs/tickets/grooming/65-sitewide-themed-notfound.md`); the developer closes VG-065, not this plan.
- **The errorComponent renders a self-contained themed frame.** A root-route errorComponent renders in place of the whole document shell (`src/components/utils/Root.tsx:208-231`), so the error screen must not depend on the `AppShell` header. It copies the account-status frame instead (`src/components/utils/Root.tsx:174-205`). The manual throw check below is the proof this composes correctly.

## Implementation steps

1. **Create the boundary components.** Files: new `src/components/utils/RouteBoundaries.tsx`; edit `src/routes/__root.tsx`. Export `RouteErrorBoundary` and `RouteNotFoundBoundary` from the new file. Both render a self-contained Emerald frame built from `common.stage`, `common.stageCentered`, `common.frame`, `common.topBar`, and `common.dialogueBox` classes, as the account-status screen does (`src/components/utils/Root.tsx:174-205`). The error screen carries a friendly message, a retry/reload action, and a `Link` back to `/teams`; the not-found screen mirrors the "ACCESS DENIED" dialogue's look (`src/routes/teams/$teamId.tsx:71-83`) with a link back to `/teams`. Wire them as `errorComponent` and `notFoundComponent` on the root Route (`src/routes/__root.tsx:10-30`). Why: today both failure classes escape to TanStack's generic fallback, which has no theme and no way back.
2. **Make the transcript parse defensive.** File: `src/components/chat/TeamChats.tsx`. Wrap the `JSON.parse` in `toTeamChatDetail` (`src/components/chat/TeamChats.tsx:46-53`) in a try/catch that returns a parse-failure signal instead of throwing, and surface it through the existing open-failure channel so the user sees a visible "chat could not be loaded" message with the retry action already wired to `detailQuery.refetch` (`src/components/chat/TeamChats.tsx:104-119`, line 437). Why: a malformed cached transcript currently crashes the whole page at render time (`src/components/chat/TeamChats.tsx:327-330`); a failed parse should cost one chat, not the page. Prefer reusing the `openFailure` channel over adding new props to `TeamChatsListView`.
3. **Keep the loader contract and scope tight.** No change to the fire-and-forget loader (`src/routes/teams/$teamId.tsx:254-261`), to `src/lib/teams/server.ts`, or to any chat pipeline file. This plan touches no schema, so no drizzle migration applies.

## Verification

- **Manual throw check** (the committed error-boundary decision's proof): run `pnpm dev`, add a temporary `throw new Error("boundary test")` in a team-page child component, load a team, and confirm the themed error screen renders with a working retry/reload action and a link back to `/teams`. Remove the throw afterwards.
- **Manual not-found check**: visit `/teams/not-a-uuid` and confirm the themed "ACCESS DENIED" dialogue still appears (regression guard — `src/lib/teams/server.ts:151-153` routes it there, not to not-found). Then visit a URL no route defines (for example `/not-a-real-page`) and confirm the new themed not-found screen appears.
- **Manual parse-failure check**: seed a saved chat's `messagesJson` with malformed JSON in the database, open that chat, and confirm the visible "chat could not be loaded" state renders and the rest of the page stays usable.
- **Lint**: `pnpm lint` (source files changed).
- **Build**: `pnpm build`.
- **No new test files**: the throw and not-found checks are router-integration behaviors the manual steps above prove directly; the plan adds no focused suite.

## Rollback and risks

- **What could go wrong.** A root-route errorComponent renders in place of the entire document shell, so a mistake can strip the theme attribute, styles, or head content from the error screen — the manual throw check is the detector. TanStack's exact root-boundary contract can also shift with router versions; re-run the throw check after any router upgrade. The parse change must not swallow genuine fetch errors: only the parse step is guarded, and the failure must surface as a message, not silence.
- **What to revert.** Reverting means removing the `errorComponent` and `notFoundComponent` keys from the root Route (`src/routes/__root.tsx:10-30`), deleting `src/components/utils/RouteBoundaries.tsx`, and restoring the plain `JSON.parse` in `toTeamChatDetail` (`src/components/chat/TeamChats.tsx:46-53`). Each piece is independently revertible.
- **Follow-up work for new tickets, not this plan.** Per-route error components with finer-grained recovery (for example a chat-local boundary that keeps the editor alive); structured error reporting from the boundary (logging the caught error server-side); component tests for the boundary screens if the throw-check manual loop proves tedious over time.
