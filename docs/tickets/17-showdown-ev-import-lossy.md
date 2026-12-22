---
id: VG-017
name: "Stop silently flooring non-canonical EVs on Showdown import"
description: "Importing standard spreads with 248/176/116 EVs floors them to editor stat points, and re-exporting produces different EVs (248 → 244). The docstring warns about other unrepresented metadata but not this."
category: functionality
severity: low
priority: 4
urgency: 6
effort: S
status: completed
files:
  - src/lib/teams/showdown.ts:405-421
related: []
dependencies: []
---

## Problem

`evToPoints` floors any EV to points (`Math.floor((ev + 4) / 8)`), so imported values not of the form `8n−4` are silently rounded; `pointsToEv` then renders a different EV on export. Users paste standard sets with 248/176/116 EVs constantly, so import→export is not a round-trip and nothing tells them.

## Evidence

- `src/lib/teams/showdown.ts:405-408` — `pointsToEv(points) = points === 0 ? 0 : 8 * points - 4`.
- `src/lib/teams/showdown.ts:418-421` — `evToPoints(ev) = Math.floor((ev + 4) / 8)`.

## Resolution

Either reject non-canonical EVs on import like other unrepresentable metadata (with a clear per-line error), or document the flooring in the import modal's hint text ("EVs are converted to stat points; non-canonical values are rounded down").

## Verification

- Existing `showdown.test.ts`: extend with a 248-EV set asserting the chosen behavior (rejection with message, or documented flooring).
