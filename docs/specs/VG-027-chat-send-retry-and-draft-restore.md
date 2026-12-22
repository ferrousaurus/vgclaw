---
kind: spec
ticket: VG-027
verified: 2026-12-22
---

# Add retry and draft restore for failed chat sends, plus message copy

**Purpose:** specify retry, draft restore, and per-message copy for the chat UI, so the developer can approve the approach before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-027. **Verified:** 2026-12-22.

## Current behavior

- **Submit clears the input unconditionally.** The ticket cites `index.tsx:256-262` for the clear; those lines have drifted — they now sit inside the presentational `ChatComposer`. `handleSubmit` sends the trimmed text with `sendMessage` and then runs `setInput("")` on the very next line, before any response arrives (`src/components/chat/index.tsx:363-379`, send at 377, clear at 378). A failed send therefore leaves the user's message in the log but gone from the input. The ticket's other two cites are also stale: `index.tsx:281` is now the Stop button's class name in `ChatComposer` (`src/components/chat/index.tsx:276-292`), and `index.tsx:149-154` is the suggestion-button props block.
- **The send-failure notice is static advice.** The error block moved into its own file: when `hasError` is true, it renders a `role="alert"` div with fixed advice text only — no Retry control (`src/components/chat/ChatNotices.tsx:53-59`). The ticket cites `index.tsx:149-154`; that error markup now lives at `ChatNotices.tsx:53-59`, with `hasError` computed from the session error (`src/components/chat/index.tsx:313`, `:416`, passed at `:425-432`).
- **A Retry pattern already exists for save failures.** The save-error notice pairs the alert with a `classes.retryButton` button wired to `onRetrySave` (`src/components/chat/ChatNotices.tsx:44-51`). The send-failure block can mirror this pattern.
- **The failed user message stays in the transcript.** The session-end contract notes that a session which ended in an error "may hold messages the server never persisted" (`src/components/chat/TeamChats.tsx:404-413`), so the last user text is recoverable from `messages` in the session (`src/components/chat/index.tsx:313`).
- **Assistant text has no copy affordance.** Assistant messages render through `Markdown` inside `Typography` (`src/components/chat/index.tsx:90-94`); no copy control exists anywhere in `ChatMessage`.
- **The named clipboard reference lives in a hook, not the route file.** The ticket calls the export modal's clipboard pattern in `$teamId.tsx` the reusable reference. The wiring sits at `src/routes/teams/$teamId.tsx:238-249`, but the implementation lives in `useTeamExportModal`: `handleCopyExport` guards `typeof navigator` and `navigator.clipboard?.writeText`, falls back to a manual-select hint that focuses and selects the textarea, writes with `navigator.clipboard.writeText`, tracks `copyState` (`"idle" | "copied" | "error"`), resets to idle after 2 seconds, and skips state updates after unmount via `isMountedRef` (`src/components/teams/use-team-export-modal.ts:59-99`, state and timer at `:7-9`). The modal renders the copied and error states with `role="status"` and `role="alert"` (`src/components/teams/TeamEditorExportModal.tsx:48-58`, button label swap at `:64-65`).
- **Programmatic input seeding has precedent.** `seedInputAndFocus` sets the composer text and refocuses it (`src/components/chat/suggestion-button-values.ts:183-189`), used today by "Ask again" (`src/components/chat/index.tsx:422`).

## Required end state

- **The failed draft survives.** When a send errors, the input shows the text that failed to send, so the user can edit and re-send it. (Mirrors the ticket's Resolution item 1.)
  - Grounded choice: keep the immediate clear at `src/components/chat/index.tsx:378` and restore the failed text when the session error appears, reusing the `seedInputAndFocus` mechanism (`src/components/chat/suggestion-button-values.ts:183-189`). Clear only on success, so a draft never outlives a delivered reply.
  - **Decision needed (developer review):** confirm how `useChat` behaves when the same text is sent again after a failure — the failed exchange may remain in `messages` (`src/components/chat/TeamChats.tsx:404-413`), so a re-send could show a duplicate user bubble. If it does, decide whether Retry replaces or appends to the failed exchange before implementing.
- **The error block has a Retry button.** The send-failure alert in `ChatNotices` gains a Retry control that re-sends the last user message. (Mirrors the ticket's Resolution item 2.) Follow the save-error Retry pattern (`src/components/chat/ChatNotices.tsx:44-51`), and keep the retry disabled while a run is in flight, matching the composer's existing `isLoading` guard (`src/components/chat/index.tsx:366`, `:276-292`).
- **Assistant messages have a copy control.** Each assistant message offers copy-to-clipboard, built on the export-modal pattern: `navigator.clipboard.writeText` with the `typeof navigator` guard, a manual-select fallback when the Clipboard API is unavailable, `"idle" | "copied" | "error"` state with a timed reset, and unmount-safe state updates (`src/components/teams/use-team-export-modal.ts:59-99`). (Mirrors the ticket's Resolution item 3.)

## Constraints

- **Do not fight autoscroll anchoring.** The log follows the stream only while the user is anchored, and the follow effect fires on `[messages, isLoading]` changes (`src/components/chat/index.tsx:400-405`, anchoring per `VG-023`). Draft restore and Retry must ride this path unchanged: no new scroll-to-bottom on error, restore, or retry. Retrying while the user is scrolled up must keep the view where it is, with the "Jump to latest" affordance behaving as VG-023 shipped it (`docs/specs/VG-023-chat-autoscroll-anchoring.md`).
- **Do not undo back-navigation-during-streaming.** VG-026 keeps Back enabled mid-stream, auto-stops the run on navigation, and requires the "Go Back and reopen it" notice to stay true (`docs/specs/VG-026-back-navigation-during-streaming.md`; notice text at `src/components/chat/ChatNotices.tsx:57`). Retry must work with auto-stop: a retry after navigating back belongs to a reopened chat, and the notice text stays intact.
- **Leave the streaming pipeline alone.** No changes to `ChatSession.tsx`, `src/routes/api/chat.ts`, event frames, or persistence. `sendMessage`, `stop`, `error`, and `isLoading` come from `useChatSession` (`src/components/chat/ChatSession.tsx:113-119`, `:140`) and are the only touchpoints. VG-015 (`docs/tickets/defined/15-chat-reconcile-409-recovery.md`) is being spec'd in parallel and fixes the 409 deadlock that error retries can trigger; do not rework history reconciliation here.
- **One affordance per control.** The save-error Retry (`src/components/chat/ChatNotices.tsx:47-49`) and the new send-failure Retry are separate rows with separate owners; do not merge or restyle the save-error path.
- **One ticket, one problem.** Scope is draft restore, send retry, and assistant-message copy. Do not change markdown rendering, suggestion flow, composer styling, or user-message copy.

## Verification

- **Manual retry and draft check** (mirrors the ticket's Verification): run `pnpm dev`, open a team's advisor chat, block the request in devtools (Network → Offline or block `/api/chat`), send a message, and confirm the typed text is back in the input. Unblock the network, press Retry, and confirm the message re-sends once and the reply streams.
- **Manual copy check** (mirrors the ticket's Verification): copy an assistant message with the new affordance, paste the clipboard into a scratch file, and confirm the contents match the rendered text. Also confirm the manual-select fallback appears when clipboard access is unavailable.
- **Manual anchoring check** (guards the VG-023 contract): scroll up while a retry reply streams and confirm the view holds position with the jump affordance; confirm the log follows as before when anchored.
- **Component tests if the plan adds them**: run with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` — the `--tsconfig` flag is mandatory. Sensible targets are a `ChatNotices` test for the Retry affordance and a `Chat` test for draft restore, following the JSX-suite pattern in `src/components/chat/AutoScroll.test.tsx`.
- **Lint and format changed files**: `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build**: `pnpm build` — SSE generator types break silently, so build after any pipeline-adjacent change.
