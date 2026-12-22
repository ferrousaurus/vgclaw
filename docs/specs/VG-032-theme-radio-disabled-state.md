---
kind: spec
ticket: VG-032
verified: 2026-12-21
---

# Make the theme modal radios truly inert while saving

**Purpose:** state what must be true so keyboard users cannot move the theme radios' selection
while a save is in flight. **Reader:** the developer reviewing this spec, and the session that
plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Citation drift.** The ticket cites `src/components/utils/ThemeModal.tsx:100-109`; the radio
  markup has since moved into the `ThemeCard` component. The current lines are cited below.
- **Disabled is advisory only.** Each theme radio sets
  `aria-disabled={selectionDisabled || undefined}` (`src/components/utils/ThemeModal.tsx:69`),
  guards its `onChange` with an early return (70-75), and calls
  `event.preventDefault()` on click when disabled (76-80). The input is visually hidden via
  `classes.srOnly` (81; CSS at `src/components/utils/ThemeModal.module.css:48-58`).
- **Keyboard still reaches the native radio machinery.** The input stays focusable, so arrow keys
  still move focus and fire change attempts. The rendered `checked` state is controlled and does
  not move (`checked={isSelected}` at `ThemeModal.tsx:68`; the group is a `role="radiogroup"`
  at 166-176), so the selection visually sticks — the unresponsive reading the ticket describes.
- **Two disabled causes.** `selectionDisabled = !isPreferenceReady || isSaving`
  (`ThemeModal.tsx:104`): the radios are inert while the preference loads and while a save runs.
  The ticket scopes the fix to the save case ("Use native `disabled` on the inputs during
  `isSaving`").
- **Save state already blocks other exits.** `closeOnEscape={!isSaving}`,
  `closeOnClickOutside={!isSaving}`, an `aria-disabled` close button
  (`ThemeModal.tsx:128-133`), and a guarded `handleClose` (106-112).
- **Disabled styling exists.** The card gets `.themeCardDisabled` (opacity and cursor
  treatment) when selection is disabled
  (`ThemeModal.tsx:57`, `ThemeModal.module.css:43-46`).

## Required end state

- **Arrow keys do nothing during a save.** While `isSaving`, the radios are natively `disabled`
  (ticket Resolution's preferred approach), or the group intercepts
  `ArrowLeft/Right/Up/Down` and prevents default — either way, arrow keys neither move the
  selection nor move focus into the group oddly. This mirrors the ticket Resolution and its
  Verification bullet.
- **Tab order is preserved.** Keyboard users can still reach and leave the modal's controls
  normally (ticket Verification bullet).
- **Styling and labels survive.** The disabled look keeps working through `.themeCardDisabled`
  and native `:disabled` styling where used (ticket Resolution: "still styleable via `:disabled`
  + the existing `.srOnly` label pattern"; grounded CSS at
  `ThemeModal.module.css:43-58`).

## Constraints

- **Grounded decision on the load case.** `selectionDisabled` has two causes
  (`ThemeModal.tsx:104`), and the ticket names native `disabled` only for `isSaving`. While the
  preference is merely loading, the inputs stay focusable with the current `aria-disabled`
  treatment unless the developer's review decides otherwise; the spec does not extend the ticket
  unilaterally.
- **Do not break the other save-state guards.** The close button, Escape, and outside-click
  guards (`ThemeModal.tsx:106-112,128-133`) depend on `isSaving` and stay as they are.
- **The saving indicator stays.** The "Saving theme preference..." status row
  (`ThemeModal.tsx:178-183`) and the `aria-busy` flag on the stack (135) already announce the
  state; the fix changes only the radios' interactivity.
- **Emerald UI bounds.** Follow `docs/ui-elements.md`: no geometry or color changes to the theme
  cards; this ticket changes form-control state semantics only.
- **Scope limit.** One ticket, one problem: the radios' inertness while saving.

## Verification

- **Focused suites.** No ThemeModal suite exists today. If the plan adds one asserting the native
  `disabled` attribute and the arrow-key behavior, run it in the required form (the `--tsconfig`
  flag is mandatory):
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/utils/ThemeModal.test.tsx`
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
- **Manual runtime check** (mirrors the ticket Verification bullet): keyboard-only, open the
  theme modal, start a theme save, and confirm arrow keys neither move the selection nor move
  focus oddly; confirm Tab order is preserved; confirm the radios become interactive again when
  the save settles.
