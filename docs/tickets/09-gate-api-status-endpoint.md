---
id: VG-009
name: "Gate /api/status behind admin or an internal listener"
description: "The readiness endpoint reports db and redis health (and a 503 with a 3s probe timeout) to any anonymous caller, giving attackers a dependency map and timing oracle."
category: security
severity: low
priority: 3
urgency: 2
effort: S
status: completed
files:
  - src/routes/api/status.ts:72-86
  - src/routes/api/health.ts:12-18
related: []
dependencies: []
---

## Problem

`/api/status` returns `{db, redis}` health unauthenticated. It is distinct from `/api/health`, which is intentionally public for liveness. The status probe's 3-second timeout is observable, letting an attacker map dependencies and detect degradation.

## Resolution

Keep `/api/health` public for load balancers. Gate `/api/status` behind `getAccountAccess` admin, or bind it to an internal-only port/token for orchestrators.

## Verification

- Anonymous GET `/api/status` returns 401/403; `/api/health` still returns 200.
