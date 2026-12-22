---
ticket: VG-034
title: "Calm screen-reader stream announcements and the mobile layout pop"
---

## Goal

While streaming, the chat log announces once — the screen-reader user hears the
"Replying..." status line instead of per-delta chatter — and a phone-width
reload paints the mobile advisor layout immediately, with no desktop-aside-to-
FAB-and-Dialog swap. Mirrors the approved spec
`docs/specs/VG-034-stream-announcements-and-mobile-layout-pop.md`.

## Current behavior

Carried from the spec, verified 2026-12-21: the chat log carries
`role="log"`, `aria-live="polite"`, and `aria-relevant="additions text"`
(`src/components/chat/index.tsx:363-371`; the ticket's `:110-117` citation
predates this and now holds suggestion-notice rendering). Streaming mutates
`messages` per delta (`src/components/chat/ChatSession.tsx:112-118`), so the
live region announces every added fragment. The `role="status"` "Replying..."
line already carries the signal while streaming
(`src/components/chat/index.tsx:389-393`). The media queries start false:
`useMediaQuery("(max-width: 1120px)", false)` and
`useMediaQuery("(max-width: 600px)", false)` live in
`src/components/teams/use-team-editor.ts:27-28` (the ticket's
`$teamId.tsx:183-184` citation predates the move; `$teamId.tsx:181-190` now
passes `editor.isMobile` and `editor.isSmallViewport` into
`TeamEditorAdvisor`). The desktop `<aside>` renders when `!isMobile`
(`src/components/teams/TeamEditorAdvisor.tsx:30-41`) and the FAB plus `Dialog`
render when `isMobile` (`TeamEditorAdvisor.tsx:43-100`), so with `false` as
the pre-hydration default a phone first paints the wide chat aside, then swaps
to FAB and Dialog after the query resolves — a visible pop, with the FAB's
`aria-expanded`/`aria-controls` (`TeamEditorAdvisor.tsx:48-51`) and focus refs
appearing under the user.

## Implementation steps

1. **Set `aria-busy` while streaming** (`src/components/chat/index.tsx:363-371`).
   Add `aria-busy={isLoading ? true : undefined}` to the log element. Settled
   decision: `aria-busy` rather than dropping `aria-live` for the duration —
   the constraint requires `role="log"`, `aria-label`, and `tabIndex` to stay
   and only the live-region behavior during streaming to change, and
   `aria-busy` is the mechanism that flips with the stream. Deriving it during
   render from `isLoading` (no effect) keeps the attribute statically
   testable and needs no new state. Keep `role="log"`, `aria-live="polite"`,
   `aria-relevant="additions text"`, `aria-label="Chat messages"`, and
   `tabIndex={0}` exactly as they are. Coordination note: VG-023 edits the
   same element (adds a scroll handler and a jump button) — whichever ticket
   executes second rebases on the other's result; neither rewrites the
   element.

2. **Move advisor visibility from JS to CSS** (`src/components/teams/TeamEditorAdvisor.tsx:28-101`,
   `src/components/teams/TeamEditor.module.css`). Settled decision: the spec's
   first mechanism — CSS media-query visibility as the source of truth — over
   the `mounted`-flag gate. Why: the `Dialog` portals to `document.body` and
   Mantine owns its visibility, and a `mounted` gate would blank the desktop
   sidebar until hydration; CSS decides the aside/FAB swap at first paint with
   no JavaScript, which is precisely what kills the pop. Concretely:
   - Render the desktop `<aside>` unconditionally (drop the `!isMobile`
     guard) and hide it with `@media (max-width: 1120px) { display: none }` in
     `TeamEditor.module.css`.
   - Render the FAB unconditionally (drop the `isMobile` guard) and hide it
     with the complement breakpoint `@media (min-width: 1121px)` — the
     complements mirror the `useMediaQuery` strings in
     `use-team-editor.ts:27-28`, which stay the source of truth for those
     numbers.
   - Keep the `Dialog` rendered with `keepMounted` and `opened={advisorOpen}`
     as today; on desktop the FAB is `display: none`, so it cannot be opened
     there.

3. **Keep the accessibility and interaction wiring intact.** The FAB's
   `aria-expanded`, `aria-controls`, `aria-label` (`TeamEditorAdvisor.tsx:45-67`)
   and the Dialog's `role`, `aria-modal`, `aria-labelledby` stay unchanged;
   `display: none` removes hidden elements from the accessibility tree, so the
   desktop FAB and aside do not leak into it. `isSmallViewport` still drives
   the Dialog position (`TeamEditorAdvisor.tsx:69-79`). The Escape handler
   keeps gating on `isMobile`
   (`src/components/teams/use-team-advisor-panel.ts:53-85`) — it stays correct
   on phones and inert on desktop, unchanged. If dropping the branch guards
   leaves the `isMobile` prop unused in `TeamEditorAdvisor`, remove the prop
   and its pass-through at `src/routes/teams/$teamId.tsx:181-190`; the hook
   value stays for the Escape gate and the media queries.

4. **Tests.** New `src/components/chat/StreamAnnouncements.test.tsx`, run
   statically with `renderToStaticMarkup` (the assertion target is an
   attribute derived at render, so no DOM is needed): render `Chat` with a
   stub session where `isLoading` is true and assert the log carries
   `aria-busy="true"` plus the base attributes; render with `isLoading` false
   and assert `aria-busy` is absent and the base attributes remain. `Chat`
   reads the session from `useChatSession()`, so export
   `ChatSessionContext` from `src/components/chat/ChatSession.tsx:24` as a
   named test-support export and wrap the component in a provider carrying
   the stub (same mechanism VG-026's suite uses; coordinate, do not duplicate).
   No production behavior changes beyond step 1. The mobile-paint half is
   verified manually (CSS behavior does not reproduce in `renderToStaticMarkup`).
   Execution note: the suite registers a `node:module` load hook that returns an
   empty module for `.css` imports, because `tsx` cannot load CSS modules
   directly. `ChatSessionContext` also carries an inline
   `react-doctor-disable-next-line react-doctor/only-export-components` comment
   so `pnpm lint` stays green with the named test-support export.

5. **Status flips and completion log** per vgclaw-executing-plan.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/StreamAnnouncements.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — component types change.
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>`.
- Manual runtime checks (mirror the ticket's Verification):
  - **Screen reader.** Start a stream with a screen reader running: confirm
    one "Replying..." announcement instead of per-token chatter.
  - **Mobile viewport.** Reload the team page at phone width: confirm no
    layout swap is visible.

## Rollback and risks

- **Revert** is restoring `src/components/chat/index.tsx`,
  `TeamEditorAdvisor.tsx`, `TeamEditor.module.css`, and `$teamId.tsx` (if
  touched), removing the `ChatSessionContext` export, and deleting the test
  file. No schema, no migrations, no SSE contract, `ChatSession`, or
  persistence changes (`vgclaw-chat-streaming` invariants).
- **Resize-across-breakpoint edge:** a Dialog opened on a phone that is then
  widened past 1120 px stays rendered (today's conditional render unmounts
  it). Verify this in the manual pass; if it is unacceptable, filing a
  "close the advisor on breakpoint flip" ticket is the follow-up — do not
  fold it in here.
- **Breakpoint drift:** the CSS media queries must mirror the
  `useMediaQuery` strings in `use-team-editor.ts:27-28`. If the strings
  change, the CSS must change with them; centralizing both in a shared
  constant is worth a small follow-up ticket if drift ever bites.
- **VG-023 touches the same log element.** Land the tickets one at a time and
  rebase the second; do not merge their edits into one change.
- **Follow-ups:** none folded in; discoveries become new tickets.

## Completion log — 2026-12-21

**What changed**

- The chat log sets `aria-busy="true"` while streaming and leaves it off while idle. The log keeps `role="log"`, `aria-live="polite"`, `aria-relevant="additions text"`, `aria-label="Chat messages"`, and `tabIndex={0}` (`src/components/chat/index.tsx`).
- The team editor advisor now renders the desktop aside and the phone FAB at all times. CSS media queries hide the aside at 1120 px and below and hide the FAB at 1121 px and above (`src/components/teams/TeamEditorAdvisor.tsx`, `src/components/teams/TeamEditor.module.css`). The `isMobile` prop was removed from the component and its pass-through (`src/routes/teams/$teamId.tsx`); the hook value still drives the Escape handler and media queries.
- `ChatSessionContext` is now exported for tests (`src/components/chat/ChatSession.tsx`).
- New `src/components/chat/StreamAnnouncements.test.tsx` checks both streaming and idle log markup.
- The ticket is set to `completed`. The plan and spec were copied into this worktree and committed with the work.

**Deviations and why**

- The worktree was created with `git -C /Users/jordanrust/source/ferrousaurus/vgclaw worktree add` because `opencode.worktree_create` bound to the wrong repository (`vgclaw-opencode`). The branch was created by that command.
- The test file registers a `node:module` load hook that stubs `.css` imports as empty modules, because `tsx` fails on CSS module imports under `node:test`. This is test-only code.
- `ChatSessionContext` has an inline `react-doctor-disable-next-line react-doctor/only-export-components` comment because `pnpm lint` flags non-component exports from a component file. The export is required by the plan for the test stub.
- A gitignored `.env.local` file with placeholder values was created locally so `pnpm build` could run; it is not committed and holds no real secrets.

**Verification**

| Command | Result |
| --- | --- |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/StreamAnnouncements.test.tsx` | Exit 0; 2 tests passed |
| `pnpm lint` | Exit 0; oxlint and react-doctor reported no issues |
| `pnpm build` | Exit 0 |
| `pnpm exec oxlint src/components/chat/index.tsx src/components/chat/ChatSession.tsx src/components/chat/StreamAnnouncements.test.tsx src/components/teams/TeamEditorAdvisor.tsx src/components/teams/TeamEditor.module.css src/routes/teams/$teamId.tsx` | Exit 0 |
| `pnpm exec oxfmt src/components/chat/index.tsx src/components/chat/ChatSession.tsx src/components/chat/StreamAnnouncements.test.tsx src/components/teams/TeamEditorAdvisor.tsx src/components/teams/TeamEditor.module.css src/routes/teams/$teamId.tsx` | Exit 0; 6 files checked |
| Manual screen-reader check: start a stream and confirm one "Replying..." announcement instead of per-token chatter | Pending the developer's accept review |
| Manual mobile viewport check: reload the team page at phone width and confirm no layout swap is visible; also check the resize-across-breakpoint Dialog edge noted under "Rollback and risks" | Pending the developer's accept review |
