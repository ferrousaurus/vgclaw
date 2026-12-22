---
kind: spec
ticket: VG-031
verified: 2026-12-21
---

# Expand touch targets on the slot gender and shiny buttons

**Purpose:** state what must be true so the slot's gender and shiny buttons are comfortably
tappable on coarse pointers. **Reader:** the developer reviewing this spec, and the session that
plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Citation drift.** The ticket cites `src/components/teams/PartySlotCard.tsx:476-486`, but that
  file is now 181 lines and composes the header row through `SlotHeaderRow`
  (`src/components/teams/PartySlotCard.tsx:128-134`). The buttons live in a new component and CSS
  module; the current lines are cited below.
- **Two small ActionIcons open menus.** The gender button (♂/♀/—) and the shiny button (★/☆) are
  `ActionIcon size="sm"` buttons that open a Mantine `Menu`
  (`src/components/teams/SlotTraitsMenus.tsx:28-37` and 84-93).
- **Hit area is well under the minimums.** The `.slotTraitsButton` class sizes the buttons at
  26 × 28 px with `padding: 0`
  (`src/components/teams/TeamEditor.module.css:456-469`). Apple HIG and Material call for 44 px
  and 48 px minimum touch targets (ticket description).
- **Labels are present.** Each button carries `aria-label` and `title`
  (`src/components/teams/SlotTraitsMenus.tsx:33-34` and 89-90), as the ticket notes.
- **The row is dense.** The trait buttons sit in `.slotTraitsGroup` with a 3 px gap
  (`TeamEditor.module.css:449-454`), inside `.slotHeaderRow` with a 6 px gap next to the nickname
  input and the ability and held-item selects
  (`TeamEditor.module.css:441-447`;
  `src/components/teams/SlotHeaderRow.tsx:36-96`).

## Required end state

- **Coarse-pointer hit area meets the minimum.** Under a `@media (pointer: coarse)` rule, the
  gender and shiny buttons' tappable area reaches at least 44 px (ticket Resolution: CSS
  hit-area expansion such as an absolutely-positioned `::before` with negative inset, or extra
  padding on `.slotTraitsButton`). This mirrors the ticket Resolution and its severity framing
  ("well under the 44px (Apple HIG) / 48px (Material) touch minimums").
- **Visual size unchanged.** The rendered button stays at its current footprint; only the hit
  area grows (ticket Resolution: "without changing the visual size").
- **No accidental adjacent hits.** Expanded targets must not make the nickname input or the
  ability and held-item selects hard to hit (ticket Verification bullet: "adjacent controls are
  not accidentally hit").

## Constraints

- **Apply only under coarse pointers.** The ticket Resolution scopes the expansion to
  `@media (pointer: coarse)`; desktop mouse behavior stays as-is.
- **Grounded tension to resolve in review.** The buttons are 26-28 px and sit 3 px apart
  (`TeamEditor.module.css:449-454,456-469`), so two 44 px targets centered on these buttons
  necessarily overlap each other and their neighbors. The plan must state how overlap is handled
  (for example, which target wins on top) so the implementation satisfies the "not accidentally
  hit" criterion rather than silently shipping ambiguous targets.
- **Keep the menu behavior and labels.** The buttons' `Menu` targets, `aria-label`, and `title`
  (`SlotTraitsMenus.tsx:28-37,84-93`) must survive unchanged; the change is CSS-only per the
  Resolution.
- **Emerald UI geometry.** Respect `docs/ui-elements.md`'s geometry rules: fixed control
  geometry, integer positions, hard pixel edges. Do not restyle or resize the visible control.
- **Scope limit.** One ticket, one problem: these two buttons' touch targets. No other controls.

## Verification

- **Focused suite.** The CSS hit area is not assertable in a node test, but the component suite
  guards against regressions in the row (the test mocks `slotTraitsButton`
  at `src/components/teams/PartySlotCard.test.tsx:49-50`). Run it in the required form (the
  `--tsconfig` flag is mandatory):
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/teams/PartySlotCard.test.tsx`
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
- **Manual runtime check** (mirrors the ticket Verification bullet): on a phone, or in Chrome
  device emulation with a coarse pointer, confirm both buttons are comfortably tappable, the
  correct menu opens from each tap, and adjacent controls are not accidentally hit.
