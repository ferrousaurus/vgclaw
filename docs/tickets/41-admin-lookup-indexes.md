---
id: VG-041
name: "Add indexes for the admin pending list and promotion lookup"
description: "The two filtering queries that aren't PK/userId joins have no supporting index: user.approved for the pending list and account.providerId for Discord promotion matching. Latent today; bites as user counts grow."
category: performance
severity: low
priority: 2
urgency: 2
effort: S
status: completed
files:
  - src/lib/db/schema.ts:18-37
  - src/lib/admin/server.ts:50
  - src/lib/admin/server.ts:98
related: [VG-010]
dependencies: []
---

## Problem

`listPendingUsers` filters `eq(user.approved, false)` with no index on `user.approved`; `promoteUser` matches on `account.providerId = 'discord'` with only `account_userId_idx` present. Both tables are small, so this is latent, not urgent. Everything else checked (`session.userId`, `account.userId`, `team.userId`, `teamChat(teamId, updatedAt)`) is correctly indexed against the actual WHERE/ORDER clauses.

## Resolution

Add a partial index `on user(approved) where approved = false` and an index `on account(providerId)` when scale warrants (pair with VG-010's audit work, which touches the same queries).

## Verification

- After migration, `EXPLAIN` both queries and confirm index usage with a seeded user table.
