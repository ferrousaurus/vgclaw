---
id: VG-033
name: "Give stale suggestions an 'ask again' path instead of a dead end"
description: "When the team changed since a suggestion was made, its buttons become permanently disabled with no recovery action from the card itself — the user must scroll up and re-prompt."
category: ui-ux
severity: medium
priority: 4
urgency: 4
effort: S
status: completed
files:
  - src/components/chat/SuggestionButtons.tsx:230
  - src/components/chat/SuggestionButtons.tsx:246
related: [VG-030]
dependencies: []
---

## Problem

`isActionable = state === "ready" && !disabled`; stale or unavailable states render fully disabled buttons with explanatory text ("Team changed since this suggestion.") but the advisor message above still shows the recommendation as live. The message's suggestion is terminally unusable with no affordance to refresh it.

## Resolution

Add a small "Ask again" action on stale/unavailable suggestion groups that seeds the chat input with a re-request prompt (e.g., "Re-suggest {option label} for slot {n}") and focuses the input.

## Verification

- Apply a different species to the slot a suggestion targeted: confirm the stale card shows its reason plus Ask again, and that Ask again produces a fresh suggestion for the new state.
