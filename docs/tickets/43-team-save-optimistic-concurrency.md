---
id: VG-043
name: "Add optimistic concurrency to team saves"
description: "Team saves are last-write-wins with no revision counter, so two tabs editing the same team silently clobber each other — chats already have revision CAS, teams do not."
category: functionality
severity: medium
priority: 5
urgency: 4
effort: M
status: defined
files:
  - src/lib/teams/server.ts:150-185
  - src/lib/db/schema.ts:100-118
related: [VG-015, VG-044]
dependencies: []
---

## Problem

`saveTeam` updates unconditionally on `eq(team.id, teamId), eq(team.userId, userId)` — the second tab to save overwrites the first's changes with no detection. The chat path solved exactly this with a `revision` column and a CAS `WHERE revision = expected` (`saveOwnedTeamChat`), so the pattern exists in-repo.

## Resolution

1. Add a `revision` integer column to `team` (migration via `drizzle-kit generate`, committing `migration.sql` + `snapshot.json` together per AGENTS.md).
2. Have `getTeam` return the revision, `saveTeam` accept and CAS on it, and return a `conflict` status on mismatch.
3. Surface a reload prompt in the editor on conflict (the chat UI's `chat_changed_reload_required` handling is the model).

## Verification

- Open one team in two tabs, edit different fields, save both: confirm the second gets a conflict status and no silent overwrite.
