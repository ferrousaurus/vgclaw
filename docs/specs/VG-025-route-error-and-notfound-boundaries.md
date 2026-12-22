---
kind: spec
ticket: VG-025
verified: 2026-12-22
---

# Add themed route-level error and not-found boundaries

**Purpose:** specify themed error and not-found boundaries for the router, so the developer can approve the approach before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-025. **Verified:** 2026-12-22.

## Current behavior

- **No route declares a boundary.** The root route defines only a `loader`, `head`, and `component` (`src/routes/__root.tsx:10-30`). The ticket cites `__root.tsx:9-28`; the lines have drifted by two, and the same three keys are the only route options today. A repo-wide search finds no `errorComponent`, `notFoundComponent`, or `notFound()` call anywhere under `src/`, so TanStack's generic fallbacks are the live defaults for both render-time throws and unmatched URLs.
- **The JSON.parse throw path still exists, but the lines moved.** The ticket cites `TeamChats.tsx:35`. Today `JSON.parse(chat.messagesJson)` lives inside `toTeamChatDetail` (`src/components/chat/TeamChats.tsx:46-53`, parse at line 51). That function runs during render: the `activeChat` memo calls it on the cached detail (`src/components/chat/TeamChats.tsx:327-330`). Malformed cached JSON therefore throws synchronously during render and lands on the generic error fallback.
- **The loader path cannot throw.** `/teams/$teamId` uses a fire-and-forget loader that swallows prefetch failures with `.catch(noop)` (`src/routes/teams/$teamId.tsx:254-261`), so a failed team fetch never reaches the router as an error.
- **A non-UUID team id already gets themed styling, not the generic not-found.** The ticket's Problem says a non-UUID `/teams/{anything}` renders the generic not-found. That claim is stale. `getTeam` checks `isMalformedTeamId` first — the guard's comment names `/teams/not-a-uuid` (`src/lib/teams/server.ts:68-75`) — and returns `{ status: "forbidden" }` for malformed ids without touching Postgres (`src/lib/teams/server.ts:151-153`). `TeamPage` renders that status as the themed "ACCESS DENIED" dialogue (`src/routes/teams/$teamId.tsx:71-83`, title at line 76). The generic not-found can only appear for a URL that matches no route, because no route calls `notFound()`.
- **Themed dialogue patterns already exist.** The team page renders query errors as a centered `dialogueBox` with a title, a body, and a Retry button ("TEAM COULD NOT BE LOADED", `src/routes/teams/$teamId.tsx:37-55`); a loading variant uses the same classes (`src/routes/teams/$teamId.tsx:26-35`). The account-status screen under the header composes `common.stage`, `common.frame`, `common.topBar`, and a `Paper` styled with `--ui-*` CSS variables (`src/components/utils/Root.tsx:174-205`). Theme and font come from `ThemeProvider` (`src/components/utils/Providers.tsx:22-23`) and the `data-theme` attribute on `<html>` (`src/components/utils/Root.tsx:211`).

## Required end state

- **A themed root errorComponent exists.** A render-time throw anywhere under the router lands on an error screen in the app's Emerald look: friendly message, a retry/reload action, and a link back to `/teams`. (Mirrors the ticket's Resolution item 1.)
  - **Decision needed (developer review):** the root component owns the whole document shell — `<html>` with the `data-theme` attribute, the `AppShell` header, and `Providers` (`src/components/utils/Root.tsx:208-231`). A root-route errorComponent renders in place of that tree, so confirm with the router version how the themed error screen composes with the document shell (or whether it must render a self-contained themed frame). The account-status screen at `src/components/utils/Root.tsx:174-205` is the in-repo reference for a full-page themed screen.
- **A themed notFoundComponent exists.** Unmatched URLs land on a not-found screen styled like the existing "ACCESS DENIED" dialogue (`src/routes/teams/$teamId.tsx:71-83`). (Mirrors the ticket's Resolution item 2.)
  - **Decision needed (developer review):** the ticket's non-UUID scenario is already themed (see Current behavior), so a `$teamId`-route notFoundComponent has nothing to catch today. Decide whether the notFoundComponent goes on the root route to cover URLs that match no route, and adjust the ticket's `/teams/not-a-uuid` verification step accordingly — that step already passes without any change.
- **The chat transcript parse cannot crash the page.** The `JSON.parse` in `toTeamChatDetail` is either wrapped behind an error boundary or parses defensively — on failure it yields a visible "chat could not be loaded" state instead of a throw. (Mirrors the ticket's Resolution item 3.) The open-failure path in `TeamChats` is the in-repo pattern for a visible failure with a retry action (`src/components/chat/TeamChats.tsx:104-119`, wired to a retry handler at line 437).

## Constraints

- **Match the Emerald UI.** Build the new screens from the existing themed dialogue classes (`common.stage`, `common.stageCentered`, `common.dialogueBox`, `common.dialogueTitle`, `common.dialogueBody`, `common.pokeballSocket`) as the team-page screens do (`src/routes/teams/$teamId.tsx:26-95`), and check a game still in `docs/references/screenshots/` before adjusting geometry or colors. `docs/ui-elements.md` is an unverified reconstruction; its `Panel.tsx` claim is obsolete — theme and font are set in `src/components/utils/Providers.tsx`.
- **Do not touch the chat pipeline.** This ticket only adds route boundary components and makes the transcript parse safe. It must not change `ChatSession`, `/api/chat`, or suggestion flow. VG-015 (`docs/tickets/defined/15-chat-reconcile-409-recovery.md`) is being spec'd in parallel and owns chat-history error recovery; keep the two tickets to disjoint files.
- **Keep the loader's fire-and-forget contract.** A failed team prefetch must still not break the route (`src/routes/teams/$teamId.tsx:255-258`); the boundaries change what a throw renders, not how fetch failures travel.
- **One ticket, one problem.** Scope is boundary components plus the parse fix. Do not restyle existing screens, add per-route error components beyond what the boundaries need, or change titles and metadata.

## Verification

- **Manual throw check** (mirrors the ticket's Verification): run `pnpm dev`, add a temporary `throw new Error("boundary test")` in a team-page child component, load a team, and confirm the themed error screen renders with a working retry/reload action and a link back to `/teams`. Remove the throw afterwards.
- **Manual not-found check** (mirrors the ticket's Verification): visit `/teams/not-a-uuid` and confirm the themed not-found appears. Note this already shows themed "ACCESS DENIED" today (`src/routes/teams/$teamId.tsx:71-83` combined with `src/lib/teams/server.ts:151-153`), so this step proves no regression unless the review decision changes the target URL — in that case, visit a URL that matches no route instead.
- **Manual parse-failure check**: seed a saved chat's `messagesJson` with malformed JSON in the database, open that chat, and confirm the visible "chat could not be loaded" state renders and the rest of the page stays usable.
- **Lint and format changed files**: `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build**: `pnpm build`.
- **Component test if the plan adds one**: run it with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` — the `--tsconfig` flag is mandatory (see `src/components/chat/AutoScroll.test.tsx` for the JSX-suite pattern).
