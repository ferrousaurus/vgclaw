---
id: VG-020
name: "Preserve the underlying error cause in roster normalization failures"
description: "stored-roster wraps every lookup failure in a generic RosterNormalizationError, discarding whether the cause was a network error, an unknown reference, or a kind mismatch — and the memoized failure repeats identically for other slots."
category: functionality
severity: low
priority: 3
urgency: 2
effort: S
status: completed
files:
  - src/lib/teams/stored-roster.ts:36-41
related: []
dependencies: []
---

## Problem

The catch converts any lookup rejection into one generic message. Because the failed promise stays memoized in `lookups`, a second slot referencing the same broken value reports the same text with no new information. Supporting legacy teams means guessing between transient and permanent causes.

## Resolution

Include the underlying reason in the message (or at minimum attach it via `error.cause` and log it server-side). The user-facing copy can stay conservative while logs carry the cause.

## Verification

- Unit test: cause a lookup to reject with "unknown reference" vs "network down" and assert the logged/attached cause distinguishes them.
