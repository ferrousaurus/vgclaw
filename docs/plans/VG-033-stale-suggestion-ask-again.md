---
ticket: VG-033
title: "Give stale suggestions an 'ask again' path instead of a dead end"
---

## Goal

A stale suggestion card carries a recovery action: a small "Ask again" control that
seeds the chat input with a re-request prompt (`Re-suggest {option label} for slot
{n}`) and focuses it, without sending anything. `ready`, `already-matches`,
`unavailable`, version-1 groups, and the notice renderings stay as they are, and
`isActionable` is unchanged.

## Current behavior

- **Citation drift from the ticket:** the ticket cites `SuggestionButtons.tsx:230` and
  `:246`; the file is now 143 lines. The cited semantics survive at the locations
  below.
- **Terminal states exist and explain themselves:** `evaluateSuggestion` yields a
  `SuggestionState` of `ready | already-matches | stale | unavailable`
  (`src/lib/teams/advisor-suggest.ts:185`). A stale option shows its specific reason,
  falling back to "Team changed since this suggestion."
  (`src/components/chat/SuggestionButtons.tsx:38-40`); an unavailable one shows
  "Unavailable (read-only)" (`SuggestionButtons.tsx:41-43`).
- **Disabled buttons, no recovery:** `isActionable` requires `state === "ready"` and a
  non-disabled prop (`SuggestionButtons.tsx:92`), so stale and unavailable options
  render as disabled buttons with the state label
  (`SuggestionButtons.tsx:98-117`). The guard at `SuggestionButtons.tsx:103-108`
  swallows clicks on non-actionable options, and `onAttemptApply` is the component's
  only callback (`SuggestionButtons.tsx:19-28`).
- **The card sits under a live recommendation:** the advisor message above the card
  still presents the suggestion as current, so the trainer must scroll up and re-prompt
  manually — the ticket's Problem.
- **Chat owns the input:** the `Chat` component holds `input` state
  (`src/components/chat/index.tsx:279`) and hands `setInput` to the composer
  (`index.tsx:405-413`). Nothing today seeds that input from a suggestion card. The
  composer's input element carries `inputId` (`index.tsx:281`, passed to
  `ChatComposer` at `index.tsx:405-413`), so focus has a handle.
- **Where `unavailable` comes from:** the component forces state `"unavailable"` when
  suggestion controls are absent (`SuggestionButtons.tsx:86`) — read-only views — and
  `evaluateSuggestion` itself returns `unavailable` only for a missing advisor
  context, version-1 legacy groups, or a missing option index
  (`advisor-suggest.ts:302-311`). With controls present, `unavailable` is therefore
  the legacy/edge case.

## Implementation steps

All changes run in the ticket's worktree. No database involvement.

1. **Add the Ask-again action to
   `src/components/chat/SuggestionButtons.tsx`.**
   - Add an optional prop `onAskAgain?: (prompt: string) => void` to
     `SuggestionButtonsProps` (`SuggestionButtons.tsx:19-28`).
   - For an option whose evaluated state is `"stale"` (controls present), render a
     small "Ask again" button inside the group container (`SuggestionButtons.tsx:73-82`),
     next to the disabled option button. Its click handler calls
     `onAskAgain(`Re-suggest ${option.label} for slot ${group.slot}`)` and nothing
     else. It does not touch `isActionable` (`SuggestionButtons.tsx:92`), the
     non-actionable click guard (`SuggestionButtons.tsx:103-108`), or the
     ready/already-matches renderings.
   - **Accessibility:** give the action an accessible name that stands alone —
     visible text "Ask again" plus an `aria-label` carrying the option label and slot
     (for example `Ask again: re-suggest {option.label} for Slot {group.slot}`) — so
     nothing depends on position or styling, matching the group's labelled structure
     (`SuggestionButtons.tsx:73-82`).
   - **Decision — `stale` only; `unavailable` gets no action.** The spec leaves this
     open. The code settles it: every in-scope `unavailable` state traces to either
     the forced no-controls state (`SuggestionButtons.tsx:86`), which the spec
     describes as read-only views without suggestion controls, or to version-1
     legacy groups and missing options (`advisor-suggest.ts:302-311`) — and version-1
     groups are explicitly out of scope in the spec's constraints. The ticket's
     Problem and Verification are entirely about stale cards after team edits, and
     its verification text accepts a stale-only action ("a stale (or unavailable,
     per the spec-review decision) group"). Rendering the action on the forced
     no-controls state would seed an input in views that opted out of suggestion
     controls.
   - The action stays enabled even while the option buttons are disabled
     (`disabled` prop, `SuggestionButtons.tsx:25`, set from
     `index.tsx:162`): it only seeds the input and never sends, so a loading or
     errored chat state cannot be violated by it.

2. **Thread the callback through `src/components/chat/index.tsx`.**
   - Extend `ChatMessageProps` (`index.tsx:46-63`) with the callback and pass it into
     `SuggestionButtons` at `index.tsx:155-167`.
   - In `Chat` (`index.tsx:272-279`), implement it: `setInput(prompt)` (the state at
     `index.tsx:279` wired to the composer at `index.tsx:405-413`) and focus the
     input by its id (`inputId`, `index.tsx:281` — `document.getElementById(inputId)?.focus()`
     or a ref threaded into `ChatComposer`, whichever the executor finds cleaner).
   - **Seed, never send:** the callback never calls `sendMessage` (`index.tsx:287`)
     and never starts a model request; the trainer still presses Send.
   - `handleAttemptApply` (`index.tsx:316-335`) and all state evaluation in
     `advisor-suggest.ts` stay untouched — VG-030 (apply-ack tied to save status)
     owns that neighbouring behavior and remains a separate open ticket.
   - The pending, error, rejected, malformed, and version-1 renderings
     (`index.tsx:108-151`) keep their current markup — they never receive the
     callback.

3. **Add the component test to `src/components/chat/SuggestionButtons.test.tsx`.**
   - Extend `renderButtons` (`SuggestionButtons.test.tsx:122-143`) to accept
     `onAskAgain` and a recorder.
   - **Presence and scope:** a group whose option evaluates to `stale` (apply a live
     change so `evaluateSuggestion` returns stale, reusing the suite's slot fixtures)
     renders the "Ask again" action with its accessible name; `ready`,
     `already-matches`, and the no-controls `unavailable` case render none.
   - **Callback payload:** the repo has no DOM-event testing library (no
     `@testing-library/react` in `package.json`; the suite renders
     `renderToStaticMarkup` only, `SuggestionButtons.test.tsx:130`), so prove the
     seeded text directly: export the prompt construction as a pure helper
     (`buildAskAgainPrompt(group, optionIndex)`) from
     `SuggestionButtons.tsx` or `suggestion-button-values.ts`, unit-test it for the
     exact `Re-suggest {option.label} for slot {n}` string, and compose the button's
     `onClick` as the one-line `onAskAgain(buildAskAgainPrompt(group, optionIndex))`.
     That is the "fires the callback carrying the seeded prompt text" criterion,
     testable without an event simulator.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/SuggestionButtons.test.tsx` — the `--tsconfig` flag is mandatory; without it JSX suites fail with "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — new props thread through three components, so the type graph changes.
- `pnpm test` — the spec requires the full suite before claiming done.
- **Manual runtime check (mirrors the ticket's Verification):** open an advisor chat,
  request a suggestion for a slot, then apply a different species to that slot in the
  editor. Confirm the card shows the stale reason plus Ask again; activate Ask again
  and confirm the input is seeded with the re-request prompt and focused; send it, and
  confirm a fresh suggestion arrives for the new team state.

## Rollback and risks

- **Revert path:** `git revert` the commit touching `SuggestionButtons.tsx`,
  `index.tsx`, the prompt helper, and the test file. Two components plus a test; no
  schema, no server route, no tool contract change — `docs/ai-advisor-tools.md` needs
  no edit because the suggestion contract itself is unchanged.
- **Wrong-state risk:** if the action ever rendered on `ready` or
  `already-matches`, it would imply a broken card where the button already works. The
  scope test (step 3) pins the action to `stale` only.
- **Focus behavior:** `document.getElementById(inputId)?.focus()` is a browser-only
  call inside an event handler, which is the same environment the composer already
  runs in; it must not run during render. The executor keeps it inside the callback.
- **Follow-up ticket worth filing:** none required. If the trainer-side flow after
  re-suggesting feels rough (for example the new suggestion arriving far from the
  card), that is a separate UX observation, not a defect of this plan.

## Completion log

**What changed.** Stale suggestion options now carry an "Ask again" button inside the suggestion group. The button has its own accessible name (`Ask again: re-suggest {option label} for Slot {slot}`) alongside the visible "Ask again" text. Clicking it builds `Re-suggest {option label} for slot {slot}` through the exported pure helper `buildAskAgainPrompt(group, optionIndex)` and calls the optional `onAskAgain` prop. It never calls `sendMessage`, no change touches `isActionable`, `handleAttemptApply`, or state evaluation in `advisor-suggest.ts`, and the action stays enabled while the option button is disabled. Only stale options render the action; `ready`, `already-matches`, the forced no-controls unavailable state, and legacy version-1 unavailable groups render none. `Chat` passes `onAskAgain` down through `ChatMessage`, and `seedInputAndFocus` writes the prompt into the chat input and focuses it by `inputId`.

**Files changed.** `src/components/chat/SuggestionButtons.tsx` (new prop and stale-only action), `src/components/chat/suggestion-button-values.ts` (exported `buildAskAgainPrompt`), `src/components/chat/index.tsx` (callback thread-through and input seed/focus), `src/components/chat/Chat.module.css` (small `.suggestionAskAgain` styling using existing UI tokens), `src/components/chat/SuggestionButtons.test.tsx` (prompt helper and stale-only scope tests), `docs/plans/VG-033-stale-suggestion-ask-again.md`, `docs/specs/VG-033-stale-suggestion-ask-again.md`, `docs/tickets/accepted/33-stale-suggestion-ask-again.md` (status), and the plan/spec copies described below.

**Deviations and why.**

- `buildAskAgainPrompt` lives in `suggestion-button-values.ts` rather than `SuggestionButtons.tsx`. The plan allowed either location; `pnpm lint` (which runs react-doctor) rejected the non-component export from the component file with `react-doctor/only-export-components`.
- The focus helper is a module-level `seedInputAndFocus` in `index.tsx` and uses `document.querySelector(\`[id="${inputId}"]\`)`instead of`document.getElementById`. The browser call stays inside the callback; extracting the helper avoided oxlint's `max-lines-per-function`(the`Chat`function had reached 151 lines against a 150 limit), and`querySelector`avoids`unicorn/prefer-query-selector`.
- Added one CSS class for the small action, which the plan implied but did not name.
- A gitignored `.env.local` with placeholder (non-secret) varlock values was created in the worktree so `pnpm build` could pass; it is not committed.
- The plan and spec were copied from the main checkout into the worktree (they were untracked there) and committed with the work.

**Merge-review note.** This worktree branches from `main`, so the sibling chat changes (VG-023, VG-026, VG-034) are not present here. This plan was written against `main` and was executed against `main`; the reviewer should expect overlap in `src/components/chat/index.tsx` and `SuggestionButtons.tsx` when merging with those lanes.

**Verification evidence.**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/chat/SuggestionButtons.test.tsx` — exit 0 (11 tests pass).
- `pnpm exec oxlint` on the changed component/helper/test files — exit 0.
- `pnpm exec oxfmt` on the changed files — exit 0.
- `pnpm lint` (oxlint + react-doctor) — exit 0.
- `pnpm build` — exit 0.
- `pnpm test` — exit 0 (244 tests pass).

**Manual runtime check.** Clicking Ask again in the browser (seed prompt, focus input, send, fresh suggestion for the new team state) is pending the developer's accept review.
