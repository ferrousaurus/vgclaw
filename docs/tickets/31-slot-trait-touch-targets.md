---
id: VG-031
name: "Expand touch targets on the slot gender and shiny buttons"
description: "The gender (♂/♀/—) and shiny (★/☆) ActionIcon buttons render at ~24-28px in a dense row, well under the 44px (Apple HIG) / 48px (Material) touch minimums, and are easy to mis-tap on mobile."
category: ui-ux
severity: medium
priority: 5
urgency: 5
effort: S
status: completed
files:
  - src/components/teams/PartySlotCard.tsx:476-486
related: [VG-034]
dependencies: []
---

## Problem

`ActionIcon size="sm"` sits next to nickname/move selects in a dense traits row. Labels are present (good), but the hit area is roughly half the minimum for pointer:coarse users.

## Resolution

Add a CSS hit-area expansion (e.g., an absolutely-positioned `::before` with negative inset or extra padding on `.slotTraitsButton`) applied under `@media (pointer: coarse)`, without changing the visual size.

## Verification

- On a phone (or Chrome device emulation), confirm the buttons are comfortably tappable and adjacent controls are not accidentally hit.
