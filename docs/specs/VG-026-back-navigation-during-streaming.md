---
kind: spec
ticket: VG-026
verified: 2026-12-21
---

# Keep Back usable while the advisor streams

**Purpose:** decide how Back stays usable during streaming so the developer can approve the approach before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-026. **Verified:** 2026-12-21.

## Current behavior

- **Back is disabled while streaming.** The detail-view header disables Back with `disabled={isLoading}` and hides its description until streaming (`src/components/chat/TeamChatsDetailView.tsx:35-44`). The ticket cites `TeamChats.tsx:92-99`; that has drifted — the Back button moved out of `TeamChats.tsx` into the `ChatDetailHeader` component in `TeamChatsDetailView.tsx`, and `TeamChats.tsx:92-99` now holds unrelated chat-open error logic.
- **A wait hint reinforces the trap.** While streaming, a status line reads "Reply in progress — wait or click Stop before going back." (`src/components/chat/TeamChatsDetailView.tsx:50-54`). If the stream stalls, the only escape is the composer's Stop button (`src/components/chat/index.tsx:251-258`).
- **`stop` already exists.** The chat session spreads `useChat`'s API, including `stop` (`src/components/chat/ChatSession.tsx:112-118`, `:139`), and `Chat` already wires it to the Stop button (`src/components/chat/index.tsx:287`, `:412`).
- **Leaving mid-stream is data-safe.** The `onSessionEnd` contract states "The server persists every delivered chunk before the browser sees it" (`src/components/chat/ChatSession.tsx:59-64`), and `TeamChats` repeats it (`src/components/chat/TeamChats.tsx:256-261`). On unmount, `onSessionEnd` fires once with the final transcript (`src/components/chat/ChatSession.tsx:126-137`) and invalidates the chat query so reopening converges on server truth (`src/components/chat/TeamChats.tsx:262-265`).
- **Back itself is simple.** `handleBack` resets state and invalidates the chats list (`src/components/chat/TeamChats.tsx:230-237`).

## Required end state

- **Back stays enabled during streaming.** The button is clickable while `isLoading`, with no wait hint telling the user to wait. (Mirrors the ticket's Resolution, first option.)
- **Navigation auto-stops the run.** Leaving the detail view mid-stream stops the in-flight run with the existing `stop` from `useChatSession`. (Mirrors the ticket's Resolution, first option. The code grounds this choice: `stop` already exists and the server persists every delivered chunk, so stopping on unmount loses nothing. If spec review finds auto-stop unsound, fall back to the ticket's second option — keep Stop-first and reword the hint to state that content is already saved.)
- **The transcript survives.** After navigating back mid-stream and reopening the chat, the partial transcript is there and no error is shown. (Mirrors the ticket's Verification bullet.)

## Constraints

- **The stream promises survival.** Every delivered chunk is persisted server-side, so leaving mid-stream must be safe and the transcript must survive (`vgclaw-chat-streaming` invariant 1, which names VG-026). A plan that traps the user during streaming works against the design.
- **Do not change the stream shape.** No new event or error frames; the client parser, persistence callbacks, and `src/routes/api/chat.ts` stay untouched (stream-shape rule).
- **Keep the end-of-session contract.** `onSessionEnd` fires exactly once on unmount (`src/components/chat/ChatSession.tsx:132-137`) and the invalidation it triggers is what makes reopen converge on server truth (`src/components/chat/TeamChats.tsx:262-265`). Auto-stop must be idempotent and must not interfere with it.
- **No persistence rework.** Per-chunk full-row writes are VG-004's problem. This ticket only changes when Back is clickable and what navigation does.
- **Keep the save-error path intact.** The chat error notice that says "Go Back and reopen it" (`src/components/chat/index.tsx:208-214`) must stay true after this change.

## Verification

- **Focused suites** (mandatory for anything touching this pipeline): `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts` — the `--tsconfig` flag is required. Add a component suite for `ChatDetailHeader`'s enabled Back and auto-stop (for example `src/components/chat/ChatDetailHeader.test.tsx`) and include it in the same command.
- **Lint and format changed files.** `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build.** `pnpm build` — SSE generator types break silently, so build after any pipeline-adjacent change.
- **Manual runtime check** (mirrors the ticket's Verification): navigate back mid-stream; confirm the run is stopped, the partial transcript is preserved on reopen, and no error is shown. Also confirm a stalled stream no longer traps the user.
