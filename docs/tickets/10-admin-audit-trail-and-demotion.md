---
id: VG-010
name: "Add an admin audit trail and a demotion path"
description: "Admin approval and promotion — the highest-privilege mutations in the app — leave no audit record, and there is no way to demote a compromised admin except by direct database edit."
category: security
severity: low
priority: 3
urgency: 3
effort: M
status: defined
files:
  - src/lib/admin/server.ts:63-67
  - src/lib/admin/server.ts:113
related: [VG-041]
dependencies: []
---

## Problem

`approveUser` and `promoteUser` update rows with no audit record; traceability is limited to implicit timestamps. The `promoteUser` comment explicitly states "Demotion is not needed", so a compromised admin session persists indefinitely through the app's own UI.

## Evidence

- `src/lib/admin/server.ts:63-67` — `update(user).set({ approved: true })`.
- `src/lib/admin/server.ts:113` — `update(user).set({ isAdmin: true, approved: true })`.

## Resolution

1. Append an audit row (actor id, target id, action, timestamp) for both mutations, or at minimum structured server-side logging.
2. Add a `demoteUser` admin action mirroring `promoteUser` (matching on Discord account, demoting and revoking approval).

## Verification

- Approve and promote in a test run and confirm the audit rows/logs exist.
- Demote a test admin and confirm they lose access on the next request.
