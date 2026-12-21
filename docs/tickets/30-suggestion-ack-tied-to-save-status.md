---
id: VG-030
name: "Tie the suggestion-applied ack to save status and stop silent no-ops"
description: "Clicking a suggestion announces 'Applied to Slot N' before the debounced autosave runs, and the handler silently no-ops when the chat session is in an error state — a control that looks enabled but does nothing."
category: ui-ux
severity: medium
priority: 5
urgency: 4
effort: M
status: defined
files:
  - src/components/chat/index.tsx:87-99
  - src/components/chat/index.tsx:233-237
related: [VG-004]
dependencies: []
---

## Problem

`handleAttemptApply` writes to the editor and sets the ack, but persistence is the team editor's debounced autosave — the ack can claim success while `saveStatus` is still idle, and on save failure the roster is never rolled back (the error row with Retry does appear, which is good). Separately, `if (isLoading || error || !teamSuggestions) return;` makes the button a silent no-op in error state.

## Resolution

1. Show the ack only once, and derive its text from `saveStatus` (saving → "saving…", error → "not saved yet", saved → confirmed) — the `formatAppliedStatus` helper already takes `saveStatus`, so wire it to the real value.
2. In error state, disable the buttons with a visible reason instead of swallowing the click.

## Verification

- Apply a suggestion with the network blocked: confirm the ack text tracks the save failure and Retry recovers; confirm the error-state button is visibly disabled with a reason.
