---
id: VG-038
name: "Slim the teams list projection"
description: "listTeams selects the full roster jsonb for every team, but the index page only needs names and species ids for thumbnails and the delete modal. Payload and serialization cost grow linearly with team count."
category: performance
severity: medium
priority: 5
urgency: 4
effort: S
status: completed
files:
  - src/lib/teams/server.ts:61-65
related: [VG-005]
dependencies: []
---

## Problem

`.select({ id, name, roster: team.roster })` ships six slots of nested JSON (species, moves, notes, EV points, natures) per team across the server-fn bridge and into the SSR-dehydrated query cache, for a list view that renders thumbnails and a delete confirmation.

## Resolution

Select a slimmed projection (e.g., species ids per populated slot, or just id/name/updatedAt), and fetch the full roster lazily where it is actually needed (the delete modal already works from names).

## Verification

- Inspect the `listTeams` response payload for a user with 10 populated teams: confirm roster JSON is gone; the index page renders identically.
