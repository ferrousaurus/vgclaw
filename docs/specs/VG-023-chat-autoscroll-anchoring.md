---
kind: spec
ticket: VG-023
verified: 2026-12-21
---

# Anchor chat auto-scroll to the bottom instead of forcing it

**Purpose:** decide how the chat log can stop yanking a scrolling user back to the bottom, so the developer can approve the approach before planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes VG-023. **Verified:** 2026-12-21.

## Current behavior

- **The effect force-scrolls.** `src/components/chat/index.tsx:355-359` sets `logRef.current.scrollTop = logRef.current.scrollHeight` unconditionally on every `[messages, isLoading]` change. This is the ticket's cited effect, but the lines have drifted: the ticket cites `index.tsx:102-106`, and the same code now sits at 355-359.
- **Deltas retrigger it.** `messages` comes from `useChatSession()` (`src/components/chat/index.tsx:287`), which wraps `useChat` over the SSE connection (`src/components/chat/ChatSession.tsx:112-118`). During streaming, `messages` changes per delta, so the log scrolls on essentially every token.
- **No anchoring state exists.** The log container (`src/components/chat/index.tsx:363-371`, `role="log"`) has no scroll listener and no "jump to latest" affordance anywhere in the chat components.

## Required end state

- **Scrolling up holds the position.** While the user is scrolled away from the bottom, streamed deltas do not move the view. (Mirrors the ticket's Verification bullet.)
- **The log tracks an anchor.** The component tracks whether the user is "anchored" to the bottom, using the ticket's Resolution test: `scrollTop + clientHeight >= scrollHeight − threshold` on scroll events, with programmatic scrolls also counting as anchoring. (Mirrors the ticket's Resolution.)
- **Unanchored shows a jump affordance.** When unanchored, the log shows a "Jump to latest ↓" control. Clicking it returns to the bottom, re-anchors, and resumes following new deltas. (Mirrors the ticket's Resolution and Verification bullet.)

## Constraints

- **Stay client-side.** This is a rendering change to `src/components/chat/index.tsx` only. It must not touch the SSE contract, `ChatSession`, or persistence (`vgclaw-chat-streaming` invariants; no new event frames).
- **Keep the log's accessibility attributes.** `role="log"`, `aria-live="polite"`, `aria-relevant="additions text"`, `aria-label="Chat messages"`, and `tabIndex={0}` at `src/components/chat/index.tsx:363-371` stay in place; VG-034 changes them separately, so plan the two tickets without conflicting rewrites of this element.
- **Default stays "follow".** A user who never scrolls up must see the same follow-the-stream behavior as today.
- **One problem.** Fix only the anchoring. Do not change message rendering, the composer, or the suggestion flow in the same change.

## Verification

- **Focused suite.** Add a component test for the anchoring behavior and run it with the exact command form `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/AutoScroll.test.tsx` (the `--tsconfig` flag is mandatory; name the file to match where the plan puts it). Cover: deltas while unanchored keep the scroll position; the affordance appears and re-anchors on click; anchored behavior still follows.
- **Lint and format changed files.** `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- **Typecheck and build.** `pnpm build`.
- **Manual runtime check** (mirrors the ticket's Verification): start a stream, scroll up, and confirm the view stays put with the jump affordance visible; click it and confirm it returns to the bottom and resumes following.
