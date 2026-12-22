---
id: VG-044
name: "Cap team creation and guard the unmount save"
description: "createTeam has no per-user limit, so one account can create unbounded rows; separately, the flush-on-unmount autosave runs after the editor is gone, and if it fails there is no retry affordance — the failure is silent."
category: functionality
severity: low
priority: 3
urgency: 3
effort: M
status: defined
files:
  - src/lib/teams/server.ts:70-81
  - src/routes/teams/$teamId.tsx:242-244
related: [VG-043]
dependencies: []
---

## Problem

1. `createTeam` inserts a fresh 6-slot roster row on every call with no cap — a storage abuse vector for a single account (pair with VG-001's rate limiting for the chat side).
2. The unmount effect fires `flushSaveRef.current()` when the snapshot is dirty. The in-flight guard and `isMountedRef`-guarded setState make that safe, but if the save _errors_ after the editor is gone, no UI exists to show it — the user believes their edits are saved.

## Resolution

1. Enforce a per-user team cap in `createTeam` (count check within the insert transaction, returning a `limit_reached` status the UI renders).
2. For the unmount save: block navigation with a "save failed" guard until resolved, or surface a global retry toast if the final flush fails.

## Verification

- Create teams up to the cap: confirm the N+1th returns a friendly limit status.
- Leave the editor with a dirty snapshot while the network is blocked: confirm the failure is visible and retryable, not silent.
