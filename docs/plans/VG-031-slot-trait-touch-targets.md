---
ticket: VG-031
title: "Expand touch targets on the slot gender and shiny buttons"
---

## Goal

Under a coarse pointer, the slot's gender and shiny buttons each have a
tappable area of at least 44 × 44 px while keeping their current 26 × 28 px
visual footprint, and expanded targets never make the nickname input, the
ability or held-item selects, or each other hard to hit.

## Current behavior

Verified 2026-12-21 against `docs/specs/VG-031-slot-trait-touch-targets.md`;
every cited line matches the code today.

- **Two small ActionIcons open menus.** The gender button (♂/♀/—) and the
  shiny button (★/☆) are `ActionIcon size="sm"` buttons that open a Mantine
  `Menu` (`src/components/teams/SlotTraitsMenus.tsx:28-37` and 84-93).
- **Hit area is well under the minimums.** The `.slotTraitsButton` class sizes
  the buttons at 26 × 28 px with `padding: 0`
  (`src/components/teams/TeamEditor.module.css:456-469`). Apple HIG and
  Material call for 44 px and 48 px minimum touch targets (ticket
  description).
- **Labels are present.** Each button carries `aria-label` and `title`
  (`SlotTraitsMenus.tsx:33-34` and 89-90).
- **The row is dense.** The trait buttons sit in `.slotTraitsGroup` with a 3 px
  gap (`TeamEditor.module.css:449-454`), inside `.slotHeaderRow` — a grid of
  `auto minmax(0, 1fr) auto` with a 6 px gap — next to the nickname input and
  the ability and held-item selects (`TeamEditor.module.css:441-447`;
  `src/components/teams/SlotHeaderRow.tsx:36-96`). Outside the row,
  `.partySlot` is a flex row with an 8 px gap between the media column and the
  slot body (`TeamEditor.module.css:229-244`), and the stats bar sits below
  the header row (`TeamEditor.module.css:596-608`).
- **Row height leaves vertical room.** The header row's third column is the
  gear stack — two `size="xs"` selects with a 3 px gap
  (`TeamEditor.module.css:530-537`), roughly 63 px tall — so the 28 px trait
  buttons are vertically centered with roughly 17 px of free row space above
  and below.

## Implementation steps

1. **Resolve the overlap tension by spacing, not z-order.** Decision
   (settled): two 44 px-wide targets centered on 26 px buttons that sit 3 px
   apart would overlap by 15 px — a third of each target would be ambiguous,
   and "which target wins on top" would mean taps aimed at one button's near
   edge open the other's menu, failing the "not accidentally hit" criterion.
   The spec's evidence therefore supports letting spacing yield: under a
   coarse pointer only, the gaps around the buttons grow so the 44 px targets
   coexist with clearances, while the visible control stays untouched. All
   offsets and gaps are integer pixels, per `docs/ui-elements.md` (integer
   positions, hard pixel edges, fixed control geometry).

2. **Add the coarse-pointer CSS block.** In
   `src/components/teams/TeamEditor.module.css`, add one `@media (pointer: coarse)`
   block at the end of the file, after the `@media (max-width: 600px)` block.
   End-of-file placement is required because the 600 px block also sets
   `.slotHeaderRow { gap: 5px }` and `.partySlot { gap: 6px }` with equal
   specificity (`TeamEditor.module.css:1449-1452,1491-1494`): a mid-file coarse
   block would lose that cascade on phone-width viewports, leaving the
   expanded targets overlapping the nickname input and media column. The block
   contains:
   - `.slotTraitsGroup { gap: 20px; }` — the two targets' centers then sit
     46 px apart (26 px button + 20 px gap), so their 44 px widths leave a
     2 px clearance between them.
   - `.slotHeaderRow { gap: 12px; }` — the shiny target extends 9 px right of
     its button, so 12 px leaves a 3 px clearance from the nickname input.
   - `.partySlot { gap: 12px; }` — the gender target extends 9 px left of its
     button, so 12 px leaves a 3 px clearance from the media column (sprite
     select and notes button).
   - `.slotTraitsButton { position: relative; }` and
     `.slotTraitsButton::before { content: ""; position: absolute; inset: -8px -9px; }`
     — the target grows to 26 + 18 = 44 px wide and 28 + 16 = 44 px tall,
     centered on the button. `position: relative` anchors the pseudo-element;
     the pseudo-element is hit-tested as part of the button, so taps on it
     open the button's menu.
   Why the vertical half needs no extra spacing: the ±8 px vertical extension
   stays inside the roughly 63 px header-row band (see Current behavior), so
   it never reaches the stats bar below or anything above the row.
   Desktop is untouched: everything lives inside the media query, matching the
   ticket Resolution's scoping, and this is CSS-only — the buttons' `Menu`
   targets, `aria-label`, and `title` (`SlotTraitsMenus.tsx:28-37,84-93`)
   survive unchanged.

3. **Run the existing row suite unchanged.** The suite mocks CSS-module
   classes as plain strings (`src/components/teams/PartySlotCard.test.tsx:49-50`),
   so the CSS change cannot regress it; running it guards the row's structure
   and the `slotTraitsButton` wiring. No new node test: the hit area is not
   assertable outside a browser, which the spec's Verification section already
   accepts.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/teams/PartySlotCard.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source (CSS module) changed.
- `pnpm exec oxfmt src/components/teams/TeamEditor.module.css`
- Manual runtime check (mirrors the ticket Verification bullet), in Chrome
  device emulation with a coarse pointer or on a phone:
  - Tap each button and confirm the correct menu opens from each tap.
  - Confirm the targets feel comfortable: in devtools, inspect the buttons'
    computed boxes and the pseudo-element offsets (44 × 44 px centered on each
    26 × 28 px button).
  - Confirm adjacent controls are not accidentally hit: a tap in the enlarged
    gap between the two buttons lands on the intended one (2 px clearance), a
    tap between the shiny button and the nickname input focuses the input
    (3 px clearance), and taps on the stats bar toggle stats rather than open
    trait menus.
  - With a mouse pointer (desktop emulation), confirm the layout and hit areas
    are unchanged.
  - Confirm the visible 26 × 28 px buttons look identical before and after.

## Rollback and risks

- **Revert path.** Restore
  `src/components/teams/TeamEditor.module.css`. One file, CSS-only — no
  component, test, schema, or routing change.
- **Risk: a cramped nickname column at minimum card width on touch.** With the
  larger gaps, a 360 px card leaves roughly 30-60 px for the nickname input
  (the party list's minimum column width); on phones the list is
  single-column at full width, so this bites only on narrow two-column
  layouts. If the manual check flags it, file a follow-up ticket to trade
  clearance for width (for example a 18 px trait gap with touching targets);
  never fold it in here.
- **Risk: taps just above or below a button.** Within the header-row band,
  taps up to 8 px above or below a button hit the button. No interactive
  control occupies that band next to the traits group, so this only widens
  what the ticket asked for; the manual check confirms the stats bar stays
  clean.
- **Risk: hybrid laptops with touchscreens.** They match `pointer: coarse`
  and get the expansion too; that is the standard media query the ticket
  Resolution names, and the spacing change is benign on desktop-sized rows.
- **Follow-ups worth filing:** the nickname-width ticket above, only if the
  manual check shows it matters.

## Completion log

**Done.** Added a `@media (pointer: coarse)` block at the end of
`src/components/teams/TeamEditor.module.css`. Under a coarse pointer, the trait
buttons' wrapper gap grows from 3 px to 20 px, the header row gap from 6 px to
12 px, and the party slot gap from 8 px to 12 px. Each trait button gets a
`::before` pseudo-element inset by −8 px vertically and −9 px horizontally,
which gives a 44 × 44 px tappable area centered on the unchanged 26 × 28 px
button. The pseudo-element belongs to the button, so a tap on it opens that
button's menu. Desktop (fine pointer) is untouched because every rule sits
inside the media query. No component, test, schema, or routing file changed.

**Deviation from the plan.** The plan first placed the coarse block right
after the `.slotTraitsButton` rules (line 473). While checking the code, I
found a later `@media (max-width: 600px)` block that sets `.slotHeaderRow`
gap to 5 px and `.partySlot` gap to 6 px with the same specificity. On phone
widths those later rules would have overridden the 12 px gaps, letting the
expanded targets overlap the nickname input and the media column. I stopped
and reported this; the orchestrator chose option A — put the whole coarse
block at the end of the file so its gaps win at every width. Step 2 of this
plan now records that placement and the reason.

**Sibling overlap for the merge reviewer.** This branch starts from main,
where VG-034's media queries in `TeamEditor.module.css` do not exist. VG-034
also edits this file, so expect a merge conflict or a careful review of the
`@media` blocks when both branches land.

**Verification run (2026-12-21).**
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/teams/PartySlotCard.test.tsx` — exit 0; 11 tests passed, 0 failed.
- `pnpm lint` (runs oxlint and react-doctor) — exit 0; no issues found.
- `pnpm exec oxfmt src/components/teams/TeamEditor.module.css` — exit 0; file already in formatted shape.

**Pending.** Manual coarse-pointer runtime checks in Chrome device emulation
or on a phone (tap each button, confirm the correct menu opens, confirm the
44 × 44 px computed hit boxes and 2 px / 3 px clearances, confirm desktop
layout is unchanged) are left for the developer's accept review. Ticket set
to completed because every automated check passed.
