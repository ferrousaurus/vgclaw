---
ticket: VG-032
title: "Make the theme modal radios truly inert while saving"
---

## Goal

While a theme save is in flight, the theme modal's radios are natively
`disabled`: arrow keys neither move the selection nor move focus into the
group oddly, keyboard users can still reach and leave the modal's controls
normally, and the disabled look keeps working through `.themeCardDisabled`.

## Current behavior

Verified 2026-12-21 against `docs/specs/VG-032-theme-radio-disabled-state.md`;
every cited line matches the code today.

- **Disabled is advisory only.** Each theme radio sets
  `aria-disabled={selectionDisabled || undefined}`
  (`src/components/utils/ThemeModal.tsx:69`), guards its `onChange` with an
  early return (70-75), and calls `event.preventDefault()` on click when
  disabled (76-80). The input is visually hidden via `classes.srOnly`
  (81; CSS at `src/components/utils/ThemeModal.module.css:48-58`).
- **Keyboard still reaches the native radio machinery.** The input stays
  focusable, so arrow keys still move focus and fire change attempts. The
  rendered `checked` state is controlled and does not move
  (`checked={isSelected}` at `ThemeModal.tsx:68`; the group is a
  `role="radiogroup"` at 166-176), so the selection visually sticks — the
  unresponsive reading the ticket describes.
- **Two disabled causes.** `selectionDisabled = !isPreferenceReady || isSaving`
  (`ThemeModal.tsx:104`): the radios are inert while the preference loads and
  while a save runs.
- **Save state already blocks other exits.** `closeOnEscape={!isSaving}`,
  `closeOnClickOutside={!isSaving}`, an `aria-disabled` close button
  (`ThemeModal.tsx:128-133`), and a guarded `handleClose` (106-112).
- **Disabled styling exists.** The card gets `.themeCardDisabled` (opacity and
  cursor treatment) when selection is disabled
  (`ThemeModal.tsx:57`, `ThemeModal.module.css:43-46`).

## Implementation steps

1. **Decide the scope: native `disabled` only while saving.** Decision
   (settled): the ticket names native `disabled` for `isSaving`, and the spec
   does not extend the ticket to the load case. While the preference is merely
   loading, the inputs keep the current advisory treatment
   (`aria-disabled` plus the guarded handlers, focusable); while `isSaving`,
   the inputs become natively disabled. `selectionDisabled`
   (`ThemeModal.tsx:104`) keeps driving the visual state for both causes.

2. **Add native `disabled` during saves.** In
   `src/components/utils/ThemeModal.tsx`:
   - Extend `ThemeCardProps` (46-51) with `isSaving: boolean` and pass
     `isSaving` from the modal's map at 167-175.
   - On the radio input (64-82), add `disabled={isSaving || undefined}`.
     Keep `aria-disabled={selectionDisabled || undefined}` and the existing
     `onChange` and `onClick` guards unchanged: while saving, native
     `disabled` makes the guards unreachable and conveys the state to screen
     readers natively; while loading, the advisory treatment continues to
     apply. The `checked={isSelected}` control and the
     `role="radiogroup"` wrapper (166-176) are untouched.
     Why: a natively disabled radio cannot receive focus, so arrow keys neither
     move the selection nor move focus into the group; disabled radios are also
     skipped in tab order while saving, which is the intended inertness. The
     close button, Escape, and outside-click guards (106-112, 128-133) and the
     saving indicator and `aria-busy` flag (135, 178-183) stay as they are. No
     CSS changes — `.themeCardDisabled` keeps applying through
     `selectionDisabled` — so `docs/ui-elements.md`'s no-geometry, no-color
     bounds hold.

3. **Export `ThemeCard` for the suite.** Add `export` to the `ThemeCard`
   function (53). Why: the save case is not reachable through the modal in the
   repo's node harness (static markup, no DOM events), but `ThemeCard` takes
   all its state as props, so the suite can render it directly and pin all
   three states. Exporting a component for tests changes no behavior.

4. **Add the ThemeCard suite.** New
   `src/components/utils/ThemeModal.test.tsx`, rendering the exported
   `ThemeCard` with `renderToStaticMarkup` (the repo's harness pattern):
   - Ready state (`selectionDisabled: false`, `isSaving: false`): the markup
     contains neither `disabled=""` nor `aria-disabled="true"`.
   - Loading state (`selectionDisabled: true`, `isSaving: false`): the markup
     contains `aria-disabled="true"` and not `disabled=""` — this pins the
     load-case decision from step 1.
   - Saving state (`selectionDisabled: true`, `isSaving: true`): the markup
     contains `disabled=""` (native inertness) and the
     `themeCardDisabled` class, keeping the disabled look.
     Decision (settled): no arrow-key simulation in the suite — the harness
     renders static markup and dispatches no events; native `disabled` makes
     arrow keys unreachable by construction, and the manual keyboard check
     covers the behavior end to end, as the spec's Verification section scopes
     it.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/ThemeModal.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — a new export and prop affect the type graph.
- `pnpm exec oxfmt src/components/utils/ThemeModal.tsx src/components/utils/ThemeModal.test.tsx`
- Manual runtime check (mirrors the ticket Verification bullet), keyboard
  only: open the theme modal, start a theme save by selecting the other theme,
  and confirm arrow keys neither move the selection nor move focus oddly;
  confirm Tab order still reaches and leaves the modal's other controls
  (close button); confirm the radios become interactive again when the save
  settles; confirm Escape, outside click, and the close button stay guarded
  while saving.

## Rollback and risks

- **Revert path.** Restore `src/components/utils/ThemeModal.tsx` and delete
  `src/components/utils/ThemeModal.test.tsx`. One component file — no CSS, no
  schema, no routing.
- **Risk: focus drop when a save starts.** If focus sits on a radio when it
  becomes natively disabled, the browser moves focus to `body`. The modal's
  other controls remain reachable, which satisfies the Tab-order criterion;
  if the manual check finds the drop jarring, file a follow-up ticket to move
  focus to the close button when a save starts; never fold that in here.
- **Risk: load case keeps advisory behavior.** Keyboard users can still move
  focus among the radios while the preference loads (the selection does not
  move). This is the spec's explicit constraint, not an oversight; a follow-up
  ticket would be needed to change it.
- **Follow-ups worth filing:** the focus-management ticket above, only if the
  manual check shows the focus drop matters.

## Completion log

- **Worktree and branch:** `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-032-theme-radio-disabled-state`, branch `VG-032-theme-radio-disabled-state`.
- **What changed:**
  - `src/components/utils/ThemeModal.tsx`: `ThemeCardProps` now takes `isSaving`, the modal passes `isSaving` to each `ThemeCard`, the radio input sets native `disabled={isSaving || undefined}` while keeping `aria-disabled`, `checked`, and the existing handlers, and `ThemeCard` is exported for the test.
  - `src/components/utils/ThemeModal.test.tsx`: new suite with three static-markup checks. Ready state has no disabled markers. Loading state has `aria-disabled="true"` and no native `disabled`. Saving state has native `disabled=""` and the `themeCardDisabled` class.
  - `docs/tickets/accepted/32-theme-radio-disabled-state.md`: status changed from `defined` to `in-progress`, then to `completed`.
- **Deviations:**
  - The test file registers Node module hooks to stub `.css` imports and `ThemeProvider.tsx`. Without the hooks, plain `tsx` fails on the CSS module extension, and importing `ThemeModal.tsx` loads `ThemeProvider` and its database/varlock runtime. `ThemeCard` uses neither the CSS file nor `ThemeProvider` at render time, so the stubs leave the asserted markup unchanged. This replaces the direct import assumed in step 4.
  - A gitignored `.env.local` file with non-secret placeholder values was created in the worktree so `pnpm build` can pass varlock validation. It is not committed.
- **Verification:**
  - `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/ThemeModal.test.tsx` → exit 0 (3 tests passed).
  - `pnpm lint` → exit 0 (oxlint and react-doctor found no issues).
  - `pnpm build` → exit 0. The first run exited 1 because required varlock variables were empty; the build passed after adding the placeholder `.env.local`.
  - `pnpm exec oxfmt src/components/utils/ThemeModal.tsx src/components/utils/ThemeModal.test.tsx` → exit 0.
  - Manual keyboard check (arrows, Tab order, escape/outside-click/close guards, recovery when save settles) → pending the developer's accept review; it cannot be run from a worktree.
