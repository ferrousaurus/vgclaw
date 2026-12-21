---
id: VG-014
name: "Stop the deadline resolver from discarding completed results"
description: "A lookup whose network result is already in hand when the deadline passes is still resolved with the timeout fallback, and the memoized failure makes every later reference to that name report unavailable."
category: functionality
severity: medium
priority: 5
urgency: 4
effort: M
status: defined
files:
  - src/lib/teams/advisor-tools/resolution-bounds.ts:121-125
related: []
dependencies: []
---

## Problem

`finishTask` runs from the lookup promise's `.then()` with the real result in hand. If `now() >= deadline` but the timer has not fired, `expire()` resolves every active task with `timeoutFallback()` — including the completed one — so a successful PokeAPI lookup is reported as `resolution_deadline_exceeded`. Because `schedule()` memoizes the promise in its cache, later references to the same name in the same invocation also report unavailable. The header comment only promises that requests _queued_ after the deadline never reach the resolver; discarding settled results goes beyond it.

## Evidence

- `src/lib/teams/advisor-tools/resolution-bounds.ts:121-125` — `if (expired || now() >= deadline) { if (!expired) expire(); return; }`.

## Resolution

If the run promise has already settled with data, resolve the task with that data. Otherwise use a distinct outcome (e.g. `resolution_completed_after_deadline`) so the model is not told the lookup failed. Keep the memoization keyed to real results only.

## Verification

- Unit test with a fake clock: resolve the lookup just past the deadline and assert the task completes with its data, and later cache hits return the data.
