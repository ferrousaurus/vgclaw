---
id: VG-018
name: "Fix baseSpeed/computedSpeed inconsistency in team analysis"
description: "baseSpeed is gated on a species having types while computedSpeed uses the same stat unconditionally, so the two numbers can disagree in the tool output."
category: functionality
severity: low
priority: 2
urgency: 2
effort: S
status: completed
files:
  - src/lib/teams/advisor-tools/analysis.ts:179
related: []
dependencies: []
---

## Problem

`baseSpeed: types.length > 0 ? speciesResolved.entry.baseStats.spe : 0` — the ternary has no purpose (a resolved species entry always has a speed stat), and the unconditional `computedSpeed` on the next lines proves it: output can show `computedSpeed: 85, baseSpeed: 0`.

## Resolution

Remove the ternary; report `speciesResolved.entry.baseStats.spe` directly.

## Verification

- Extend the analysis test to assert `baseSpeed === computedSpeed - modifiers` for a resolved slot.
