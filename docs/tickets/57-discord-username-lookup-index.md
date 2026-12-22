---
id: VG-057
name: "Index the case-insensitive Discord username lookups"
description: "Two admin lookups filter on lower(user.discordUsername) inside raw SQL. No index serves that expression, so each lookup scans the user table instead of using an index."
category: performance
severity: low
priority: 3
urgency: 2
effort: S
status: grooming
files:
  - src/lib/admin/server.ts:116
  - src/lib/admin/server.ts:147
related: [VG-041]
dependencies: []
---

## Description

The promotion match (`src/lib/admin/server.ts:116`) and the chat-caps user
lookup (`src/lib/admin/server.ts:147`) both filter with
`lower(user.discordUsername) = <input>` inside a raw SQL template. A plain
index on `user.discordUsername` does not serve a lowercased expression, so
each query scans the table.

VG-041 adds indexes for the admin pending list and the promotion lookup's
status filter. It does not cover this expression.

## Acceptance Criteria

- An expression index (or an equivalent functional index) serves
  `lower(user.discordUsername)`.
- The index follows the Postgres index rules in the
  supabase-postgres-best-practices skill.
- The generated `migration.sql` and `snapshot.json` are committed together,
  per repo AGENTS.md.
- `EXPLAIN` on both queries shows the index in use.
