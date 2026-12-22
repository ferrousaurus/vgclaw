---
id: VG-019
name: "Filter suggestion warnings to the severities the option introduced"
description: "Suggestion options inherit every pre-existing issue on the slot — including error-severity ones — and render them as 'Warning:', blurring the errors/warnings distinction the tool contract maintains."
category: functionality
severity: low
priority: 3
urgency: 3
effort: S
status: completed
files:
  - src/lib/teams/advisor-tools/suggest.ts:148
related: []
dependencies: []
---

## Problem

`warnings` for a suggestion option map over `slotInspection?.issues` deduplicated by message only. Baseline errors the option did not cause (deliberately not rejected) appear as "Warning: Move X is not in Y's reference learnset." on a button that would, in fact, keep that condition.

## Evidence

- `src/lib/teams/advisor-tools/suggest.ts:148` — `new Set((slotInspection?.issues ?? []).map((issue) => issue.message.slice(0, 400)))`.

## Resolution

Filter to `issue.severity === "warning" || issue.severity === "incomplete"` (or label pre-existing errors distinctly, e.g. "Already present: …").

## Verification

- Unit test: a slot with a pre-existing error-severity issue plus a fix option; assert the option's warnings do not present the error as a new warning.
