---
ticket: VG-026
title: "Keep Back usable while the advisor streams"
---

## Goal

Back stays clickable while the advisor streams, and leaving the detail view
mid-stream auto-stops the in-flight run with the existing `stop`. After
navigating back mid-stream and reopening the chat, the partial transcript is
there and no error is shown. Mirrors the approved spec
`docs/specs/VG-026-back-navigation-during-streaming.md`.

## Current behavior

Carried from the spec, verified 2026-12-21: the detail header disables Back
with `disabled={isLoading}` and hides its description until streaming
(`src/components/chat/TeamChatsDetailView.tsx:35-44`); while streaming, a
status line reads "Reply in progress — wait or click Stop before going back."
(`TeamChatsDetailView.tsx:50-54`). `stop` already exists on the chat session
(`src/components/chat/ChatSession.tsx:112-118`, `:139`) and `Chat` wires it to
the composer's Stop button (`src/components/chat/index.tsx:287`, `:412`).
Leaving mid-stream is data-safe: the server persists every delivered chunk
before the browser sees it (`ChatSession.tsx:59-64`), `onSessionEnd` fires
once on unmount with the final transcript
(`ChatSession.tsx:126-137`, `:132-137`), and the invalidation it triggers makes
reopening converge on server truth (`src/components/chat/TeamChats.tsx:256-265`).
`handleBack` resets state and invalidates the chats list
(`src/components/chat/TeamChats.tsx:230-237`).

## Implementation steps

1. **Enable Back during streaming** (`src/components/chat/TeamChatsDetailView.tsx:35-44`).
   Remove `disabled={isLoading}` and the `aria-describedby` wiring that points
   at the wait hint. Settled decision: this plan takes the ticket's first
   option — Back enabled with auto-stop — because the spec's evidence already
   settles it (`stop` exists on the session and the server persists every
   delivered chunk, so stopping on the way out loses nothing); the spec's
   fallback (keep Stop-first and reword the hint) is recorded in Rollback and
   risks, not planned.

2. **Auto-stop on the way out** (`src/components/chat/TeamChatsDetailView.tsx:22-57`).
   In `ChatDetailHeader`'s Back `onClick`, call `stop()` first, then
   `onBack()`. `ChatDetailHeader` already sits inside the
   `ChatSessionProvider`, so it reads `stop` and `isLoading` straight from
   `useChatSession()` — no callback mirroring. Guard the `stop()` call with
   `isLoading` so the intent is explicit and the call is a no-op when no run
   is active. This touches no stream shape: no new event or error frames, the
   client parser and `src/routes/api/chat.ts` stay untouched (stream-shape
   rule), and stopping does not interfere with `onSessionEnd`, which still
   fires exactly once on unmount (`ChatSession.tsx:132-137`).

3. **Drop the wait hint** (`src/components/chat/TeamChatsDetailView.tsx:50-54`).
   Delete the "Reply in progress — wait or click Stop before going back."
   status line and its `streamingHintId`. The composer's Stop button
   (`src/components/chat/index.tsx:251-258`) stays as-is; it remains useful for
   stopping without leaving.

4. **Keep the save-error path truthful** (`src/components/chat/index.tsx:208-214`).
   The notice "Go Back and reopen it before trying again." stays accurate —
   Back now always works, so nothing here changes. Recorded so the executor
   verifies the copy still holds rather than silently keeping it.

5. **Test support: expose the session context**
   (`src/components/chat/ChatSession.tsx:24`). Export `ChatSessionContext` as
   a named export so the component suite can wrap `ChatDetailHeader` in a
   provider carrying a stub session (`isLoading: true`, a spy `stop`,
   `messages: []`). Why: the header reads state through context, and a real
   provider opens an SSE connection — a stub keeps the test hermetic and the
   SSE pipeline untouched. This export is test support only; no production
   behavior changes.

6. **Tests.** New `src/components/chat/ChatDetailHeader.test.tsx` covering:
   Back renders enabled while `isLoading` is true; clicking Back calls `stop`
   then `onBack`; the wait-hint text is gone from the markup. The suite needs
   a click, so it needs a DOM — the repo has none (existing component suites
   use `renderToStaticMarkup`, e.g.
   `src/components/chat/SuggestionButtons.test.tsx:18-19`). Settled decision:
   add `jsdom` as a devDependency and install its globals in this test file,
   then drive the component with `react-dom/client`'s `createRoot` (same
   setup VG-023's suite uses; coordinate the dependency, not a second copy).
   The spec also mandates running the pipeline suites alongside: include
   `src/lib/chats/stream.test.ts` and `src/lib/chats/history.test.ts` in the
   same command even though the lane touches only the header component — they
   are the pipeline's regression net.

7. **Status flips and completion log** per vgclaw-executing-plan.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts src/components/chat/ChatDetailHeader.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — the change is pipeline-adjacent, and SSE generator types
  break silently (`vgclaw-chat-streaming`).
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- Manual runtime check (mirrors the ticket's Verification): navigate back
  mid-stream; confirm the run is stopped, the partial transcript is preserved
  on reopen, and no error is shown. Also confirm a stalled stream no longer
  traps the user.

## Rollback and risks

- **Revert** is restoring `src/components/chat/TeamChatsDetailView.tsx`,
  removing the `ChatSessionContext` export from `ChatSession.tsx`, deleting
  `ChatDetailHeader.test.tsx`, and removing the `jsdom` devDependency if no
  other suite (VG-023) uses it. No schema, no migrations, no route or parser
  changes.
- **Auto-stop discards undelivered output.** Model text the server has not
  delivered when `stop()` lands is gone — that is the accepted trade the spec
  records (every delivered chunk is persisted; undelivered chunks were never
  shown). Per-chunk full-row write timing remains VG-004's lane and is not
  touched here.
- **Fallback path if auto-stop proves unsound** (for example `stop()` failing
  to abort the fetch): the spec's recorded fallback is Back kept disabled with
  the hint reworded to state content is already saved. Re-planning with that
  option is the contingency — do not improvise a third variant mid-execution.
- **`jsdom` is a shared devDependency** with VG-023's suite; add it once.
- **Follow-ups:** none folded in; discoveries become new tickets.

## Completion log

**Status:** Completed 2026-12-21. All automated verification commands passed. The manual runtime check is pending the developer's accept review.

**What changed**

- `src/components/chat/TeamChatsDetailView.tsx`: Back is no longer disabled while the advisor streams. Clicking Back calls `stop()` when a run is active, then calls `onBack()`. The wait hint and its `streamingHintId` wiring are gone. `ChatDetailHeader` is now a named export so the new component test can render it with a stub session.
- `src/components/chat/ChatSession.tsx`: `ChatSessionContext` is now a named export for test support. Production behavior is unchanged, and `useChatSession` remains the only production reader.
- `src/components/chat/ChatDetailHeader.test.tsx`: New suite. It checks that Back is enabled while streaming, that the wait hint is gone, that clicking Back calls `stop` before `onBack` during a run, and that clicking Back when idle does not call `stop`.
- `package.json`, `pnpm-lock.yaml`: Added `jsdom` and `@types/jsdom` as devDependencies.
- `docs/plans/VG-026-back-navigation-during-streaming.md`, `docs/specs/VG-026-back-navigation-during-streaming.md`: Copied from the main checkout and committed with the work.
- `docs/tickets/accepted/26-back-navigation-during-streaming.md`: Status set to `in-progress`, then to `completed`.

**Deviations from the plan and why**

- The plan said to export `ChatSessionContext` only. The suite also needed `ChatDetailHeader` exported because the component was module-private. The export is test support only and changes no behavior.
- `@types/jsdom` was added beside `jsdom` because `pnpm build` failed with TS7016 until the declarations were present.
- The test file registers a Node module load hook (`registerHooks`) that stubs `.css` imports. Node cannot load the CSS modules that `TeamChatsDetailView.tsx` imports through `index.tsx`. This stub applies to the test process only and touches no production file.
- `ChatSessionContext` carries a `react-doctor-disable-next-line react-doctor/only-export-components` comment with its reason. `pnpm lint` failed on that export until the comment was added, using the same pattern the repo already uses elsewhere.
- A gitignored `.env.local` with non-secret placeholder values was created in the worktree so `pnpm build` could run its varlock check. It is not committed.
- The plan did not ask to remove the now-unused `.streamingHint` class from `src/components/chat/TeamChats.module.css`. It was left in place as out-of-scope cleanup.
- The `src/components/chat/index.tsx` save-error copy still holds: "Go Back and reopen it before trying again." Back now always works, so the text is accurate without edits.

**Merge note:** Sibling lane VG-034 adds a `ChatSessionContext` export on its own branch. This branch creates its own export because the worktree branches from main. The merge reviewer should keep one export when the lanes meet.

**Verification evidence**

| Command                                                                                                                                                      | Exit status                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts src/components/chat/ChatDetailHeader.test.tsx` | 0 (14 tests passed, 0 failed)         |
| `pnpm lint`                                                                                                                                                  | 0                                     |
| `pnpm build`                                                                                                                                                 | 0 (with the placeholder `.env.local`) |
| `pnpm exec oxlint src/components/chat/TeamChatsDetailView.tsx src/components/chat/ChatSession.tsx src/components/chat/ChatDetailHeader.test.tsx`             | 0                                     |
| `pnpm exec oxfmt src/components/chat/TeamChatsDetailView.tsx src/components/chat/ChatSession.tsx src/components/chat/ChatDetailHeader.test.tsx`              | 0                                     |

**Manual runtime check (pending the developer's accept review):** navigate back during a live stream; confirm the run stops, the partial transcript is preserved on reopen, and no error appears. Also confirm a stalled stream no longer traps the user.
