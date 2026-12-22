---
kind: spec
ticket: VG-034
verified: 2026-12-21
---

# Calm screen-reader stream announcements and the mobile layout pop

**Purpose:** decide how the chat log stops announcing every streamed delta and how phones stop painting the desktop advisor layout first, so the developer can approve both approaches before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-034. **Verified:** 2026-12-21.

## Current behavior

- **The log announces every addition.** The chat log carries `role="log"`, `aria-live="polite"`, and `aria-relevant="additions text"` (`src/components/chat/index.tsx:363-371`). The ticket cites `index.tsx:110-117`; that has drifted — the log element now sits at 363-371, and `index.tsx:110-117` holds unrelated suggestion-notice rendering.
- **Each delta adds text, so each delta announces.** Streaming mutates `messages` per delta (`src/components/chat/ChatSession.tsx:112-118`), and the live region announces the added text each time — partial sentences, repeatedly.
- **The status line already carries the signal.** While streaming, a `role="status"` element shows "Replying..." (`src/components/chat/index.tsx:389-393`). The ticket cited it at `index.tsx:227`; it has drifted to 389-393.
- **The media queries start false.** `useMediaQuery("(max-width: 1120px)", false)` and `useMediaQuery("(max-width: 600px)", false)` live in `src/components/teams/use-team-editor.ts:27-28`. The ticket cites `src/routes/teams/$teamId.tsx:183-184`; that has drifted — the queries moved into `use-team-editor.ts`, and `$teamId.tsx:181-190` now just passes `editor.isMobile` and `editor.isSmallViewport` into `TeamEditorAdvisor`.
- **The branch is a conditional render, not CSS.** The desktop `<aside>` renders when `!isMobile` (`src/components/teams/TeamEditorAdvisor.tsx:30-41`) and the FAB plus `Dialog` render when `isMobile` (`src/components/teams/TeamEditorAdvisor.tsx:43-100`). With `false` as the pre-hydration default, a phone first paints the wide chat aside, then swaps to FAB and Dialog after the query resolves — a visible pop, with the FAB's `aria-expanded`/`aria-controls` (`TeamEditorAdvisor.tsx:48-51`) and focus refs appearing under the user.

## Required end state

- **One announcement per stream, not per token.** While streaming, the log sets `aria-busy="true"` (or drops `aria-live` for the duration), so a screen-reader user hears the "Replying..." status line instead of per-delta chatter. (Mirrors the ticket's Problem 1 and Resolution 1, checked by the ticket's first Verification bullet.)
- **The first mobile paint is already mobile.** Either both branches render with CSS media-query visibility as the source of truth, or the shell gates on a `mounted` flag — either way, a phone-width reload shows no layout swap. (Mirrors the ticket's Problem 2 and Resolution 2, checked by the ticket's second Verification bullet.)

## Constraints

- **Keep the advisor's accessibility wiring.** The FAB's `aria-expanded`, `aria-controls`, and `aria-label` and the Dialog's `role`, `aria-modal`, and `aria-labelledby` (`src/components/teams/TeamEditorAdvisor.tsx:45-67`) must survive the swap mechanism unchanged in behavior.
- **Keep Escape-to-close.** The Escape handler closes the advisor only when `isMobile` is true (`src/components/teams/use-team-advisor-panel.ts:53-85`); whichever swap mechanism wins must keep that behavior correct on phones and inert on desktop.
- **Keep the log's base semantics.** `role="log"`, `aria-label="Chat messages"`, and `tabIndex={0}` stay (`src/components/chat/index.tsx:363-371`); only the live-region behavior during streaming changes. VG-023 touches the same element separately — coordinate the two tickets so they do not conflict.
- **Client-side only.** No SSE contract, `ChatSession`, or persistence changes (`vgclaw-chat-streaming` invariants).
- **One problem, two halves.** Both fixes belong to this one ticket, but neither may pull in unrelated mobile layout work; VG-031 (slot touch targets) is related context, not scope.

## Verification

- **Focused suite.** Add a component test rendering `Chat` with `isLoading` and asserting the log's `aria-busy` (or suspended live-region) state. Run it with the exact command form `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/StreamAnnouncements.test.tsx` (the `--tsconfig` flag is mandatory; name the file to match where the plan puts it).
- **Lint and format changed files.** `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build.** `pnpm build`.
- **Manual runtime checks** (mirror the ticket's Verification):
  - **Screen reader.** Start a stream with a screen reader running: confirm one "Replying..." announcement instead of per-token chatter.
  - **Mobile viewport.** Reload the team page at phone width: confirm no layout swap is visible.
