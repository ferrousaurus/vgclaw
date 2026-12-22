---
ticket: VG-023
title: "Anchor chat auto-scroll to the bottom instead of forcing it"
---

## Goal

While the user is scrolled away from the bottom, streamed deltas no longer move
the chat log. The log tracks an anchor to the bottom, and when the user is
unanchored it shows a "Jump to latest ↓" control that returns to the bottom,
re-anchors, and resumes following the stream. A user who never scrolls up sees
the same follow-the-stream behavior as today. Mirrors the approved spec
`docs/specs/VG-023-chat-autoscroll-anchoring.md`.

## Current behavior

Carried from the spec, verified 2026-12-21: the effect sets
`logRef.current.scrollTop = logRef.current.scrollHeight` unconditionally on
every `[messages, isLoading]` change (`src/components/chat/index.tsx:355-359`);
`messages` comes from `useChatSession()` (`src/components/chat/index.tsx:287`),
which wraps `useChat` over the SSE connection
(`src/components/chat/ChatSession.tsx:112-118`), so the log scrolls on
essentially every streamed delta. The log container
(`src/components/chat/index.tsx:363-371`, `role="log"`) has no scroll listener
and no jump affordance anywhere in the chat components.

## Implementation steps

1. **Extract the anchor formula** (`src/components/chat/scroll-anchor.ts`, new
   file). Export `isAnchoredToBottom(scrollTop, clientHeight, scrollHeight,
   threshold)` returning `scrollTop + clientHeight >= scrollHeight - threshold`.
   Default the threshold to 40 (settled decision: the spec names a threshold
   but no value; 40 px tolerates fractional line heights and a growing last
   message without dropping the anchor, while staying small enough that a
   deliberate scroll-up of a few pixels reads as intentional). Why a separate
   module: the formula is unit-testable without a DOM and stays in one place.

2. **Track the anchor in `Chat`** (`src/components/chat/index.tsx:282`,
   `:355-359`, `:363-371`). Add an `anchored` state initialized to `true` — the
   default must stay "follow". Attach an `onScroll` handler to the log
   container that recomputes `anchored` with `isAnchoredToBottom` from the
   element's live metrics. This satisfies "programmatic scrolls also count as
   anchoring" for free: the effect's own scroll fires the same handler through
   the same formula.

3. **Stop force-scrolling when unanchored** (`src/components/chat/index.tsx:355-359`).
   Keep the effect but make it conditional: scroll to the bottom only when
   `anchored` is true. This is the ticket's core fix — deltas arriving while
   the user is scrolled away no longer move the view.

4. **Add the jump affordance** (`src/components/chat/index.tsx`,
   `src/components/chat/Chat.module.css`). When `anchored` is false, render a
   "Jump to latest ↓" button positioned over the log (a new absolutely
   positioned wrapper and button style in `Chat.module.css`). Clicking it sets
   `scrollTop` to `scrollHeight` and `anchored` to true; the scroll handler
   confirms the anchor on the event that follows. Never render it while the
   log is empty.

5. **Keep the log's accessibility attributes in place**
   (`src/components/chat/index.tsx:363-371`). `role="log"`,
   `aria-live="polite"`, `aria-relevant="additions text"`,
   `aria-label="Chat messages"`, and `tabIndex={0}` stay untouched; only the
   scroll behavior and an overlay button are added. Coordination note: VG-034
   edits the same element (adds `aria-busy`) — whichever ticket executes
   second rebases on the other's result; neither rewrites the element.

6. **Tests.** Two focused suites:
   - `src/components/chat/scroll-anchor.test.ts` — plain `node:test` on the
     formula: anchored at bottom, unanchored 40 px up, boundary case exactly at
     the threshold, and a large `scrollHeight` (no DOM needed).
   - `src/components/chat/AutoScroll.test.tsx` — the spec's component suite,
     covering: deltas while unanchored keep the scroll position; the
     affordance appears and re-anchors on click; anchored behavior still
     follows. This needs a real DOM (scroll events, clicks), and the repo has
     none — every existing component suite uses `renderToStaticMarkup`
     (`src/components/chat/SuggestionButtons.test.tsx:18-19`), which cannot do
     either. Settled decision: add `jsdom` as a devDependency and install its
     `document`/`window` globals in this test file, then drive the component
     with `react-dom/client`'s `createRoot`. `Chat` reads the session from
     `useChatSession()`, so the suite needs to inject a stub session; export
     the `ChatSessionContext` from `ChatSession.tsx` as a named test-support
     export and wrap the component in a provider carrying a stub (messages,
     `isLoading`, `stop`, `sendMessage`, `error`, `threadId`). No production
     behavior changes.

7. **Status flips and completion log** per vgclaw-executing-plan.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/scroll-anchor.test.ts src/components/chat/AutoScroll.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — component types change.
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- Manual runtime check (mirrors the ticket's Verification): start a stream,
  scroll up, confirm the view stays put with the jump affordance visible; click
  it and confirm it returns to the bottom and resumes following.

## Rollback and risks

- **Revert** is restoring `src/components/chat/index.tsx` and
  `Chat.module.css` and deleting `scroll-anchor.ts`, the two test files, and
  the `ChatSessionContext` export. No schema, no migrations, no pipeline
  files — the SSE contract, `ChatSession`, and persistence are untouched
  (`vgclaw-chat-streaming` invariants).
- **`jsdom` is a shared addition:** VG-026's component suite needs it too. If
  this plan is rolled back while VG-026 has landed, keep the devDependency.
- **Threshold feel:** 40 px is a first guess. If users report premature
  unanchoring (tiny drifts dropping the anchor), tune the constant — file that
  as a new ticket rather than folding it in here.
- **VG-034 touches the same log element.** Land the tickets one at a time and
  rebase the second; do not merge their edits into one change.
- **Follow-ups:** none folded in; discoveries become new tickets.

## Completion log

**Executed:** 2026-12-21 in worktree
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-023-chat-autoscroll-anchoring`
on branch `VG-023-chat-autoscroll-anchoring`.

### What changed

- Added `src/components/chat/scroll-anchor.ts` with `isAnchoredToBottom(scrollTop,
  clientHeight, scrollHeight, threshold = 40)`.
- `src/components/chat/index.tsx`: the chat now tracks an `anchored` flag that
  starts `true`. The log's `onScroll` handler recomputes it with
  `isAnchoredToBottom` from the element's live metrics. The follow effect scrolls
  only while anchored. When unanchored and the log has messages, a "Jump to
  latest ↓" button sits over the log; clicking it scrolls to the bottom and
  re-anchors. The log element keeps `role="log"`, `aria-live`, `aria-relevant`,
  `aria-label`, and `tabIndex={0}` unchanged.
- `src/components/chat/index.tsx` now has an internal `ChatLog` component that
  renders the log wrapper, the scroll container, and the jump button.
- `src/components/chat/Chat.module.css`: added `.logWrapper` (relative position,
  flex fill) and `.jumpToLatest` (absolute position over the log, existing theme
  variables).
- `src/components/chat/ChatSession.tsx`: exported `ChatSessionContext` as a
  test-support export.
- Added `jsdom` (and `@types/jsdom`) as dev dependencies.
- Added `src/components/chat/scroll-anchor.test.ts` (formula tests) and
  `src/components/chat/AutoScroll.test.tsx` (jsdom component tests for following
  while anchored, holding position while unanchored, click-to-re-anchor, and no
  affordance on an empty log).

### Deviations from the plan

- The test file registers a small Node module hook that stubs `.css` imports
  with an empty class map. `tsx` cannot import CSS modules, and `Chat` imports
  its stylesheet. The tests also wrap `Chat` in `MantineProvider` because
  `Typography` requires it.
- Added `@types/jsdom` because `pnpm build` failed on missing type declarations
  for `jsdom`.
- Moved the log markup into an internal `ChatLog` component and kept a ref
  mirror of `anchored` for the follow effect. This was needed to satisfy the
  repo's `oxlint` limits (`max-lines-per-function`, `max-lines`) and the
  `react-you-might-not-need-an-effect` `no-event-handler` rule without
  changing behavior.
- Added one `react-doctor-disable-next-line
  react-doctor/only-export-components` comment on the `ChatSessionContext`
  export because the plan requires that export from `ChatSession.tsx`.
- `pnpm build` needed required varlock variables. A gitignored `.env.local`
  with non-secret placeholder values was created in the worktree for the build
  only and is not committed.
- Sibling lanes: VG-026 and VG-034 on other branches also add a
  `ChatSessionContext` export, and VG-026 adds `jsdom` too. The merge reviewer
  must reconcile those duplicate additions; this lane deliberately includes
  both because it branched from main without the sibling work.

### Verification evidence

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/scroll-anchor.test.ts src/components/chat/AutoScroll.test.tsx`
  — exit 0, 8 tests passed.
- `pnpm lint` — exit 0, oxlint and react-doctor reported no issues.
- `pnpm build` — exit 0 (with gitignored `.env.local` placeholders).
- `pnpm exec oxlint src/components/chat/index.tsx src/components/chat/ChatSession.tsx src/components/chat/scroll-anchor.ts src/components/chat/scroll-anchor.test.ts src/components/chat/AutoScroll.test.tsx`
  — exit 0.
- `pnpm exec oxfmt src/components/chat/index.tsx src/components/chat/ChatSession.tsx src/components/chat/scroll-anchor.ts src/components/chat/scroll-anchor.test.ts src/components/chat/AutoScroll.test.tsx src/components/chat/Chat.module.css`
  — exit 0.
- Manual runtime check (live browser: scroll up during a stream, confirm the
  view holds and the button shows, click it and confirm follow resumes) —
  **pending the developer's accept review**.

All automated verification commands passed. The ticket is `completed`; the
developer's manual accept review is still open.
