---
kind: spec
ticket: VG-041
verified: 2026-12-21
---

# Add indexes for the admin pending list and promotion lookup

**Purpose:** give the two admin filtering queries that no index supports — the pending-approval list and the Discord promotion match — the indexes their WHERE clauses need, before user counts grow. **Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **The pending list filters an unindexed column.** `listPendingUsers` runs `.where(eq(user.approved, false))` ordered by `createdAt`, `id` (`src/lib/admin/server.ts:65-69`). The `user` table (`src/lib/db/schema.ts:20-39`) has `approved` as a plain boolean column (`src/lib/db/schema.ts:29`); its only table constraint is the theme check (`src/lib/db/schema.ts:38`). No index covers `approved`.
- **The promotion lookup filters an unindexed column.** `promoteUser` joins `account` and filters `account.providerId = 'discord' and lower(user.discordUsername) = <username>` (`src/lib/admin/server.ts:111-117`). The `account` table (`src/lib/db/schema.ts:78-100`) carries only `account_userId_idx` (`src/lib/db/schema.ts:99`); `providerId` (`src/lib/db/schema.ts:83`) is unindexed.
- **The rest is already indexed, as the ticket records.** `session_userId_idx` (`src/lib/db/schema.ts:75`), `account_userId_idx` (`src/lib/db/schema.ts:99`), `team_userId_idx` (`src/lib/db/schema.ts:137`), and `team_chat_teamId_updatedAt_idx` (`src/lib/db/schema.ts:156`) match their queries' WHERE/ORDER clauses.
- **The ticket calls this latent, not urgent.** Both tables are small today; the cost grows with user count (ticket Problem).
- **Related ticket VG-010** (`docs/tickets/defined/10-admin-audit-trail-and-demotion.md`) touches the same mutations — `approveUser` (`src/lib/admin/server.ts:81-85`) and the promotion update (`src/lib/admin/server.ts:131`). Ticket 10's cited lines 63-67 and 113 have drifted to those lines; the behavior is unchanged.
- **Citation drift:** the ticket cites `src/lib/db/schema.ts:18-37`, `src/lib/admin/server.ts:50`, and `src/lib/admin/server.ts:98`. The user table now sits at `src/lib/db/schema.ts:20-39`, the pending-list filter at `src/lib/admin/server.ts:65-69`, and the promotion match at `src/lib/admin/server.ts:111-117`. All behaviors are unchanged.

## Required end state

- **A partial index supports the pending list.** An index on `user` filtered to `approved = false` exists, per the ticket's Resolution. The Supabase Postgres guidance favors a partial index when queries consistently filter the same condition, because it is smaller and faster for that query (`.agents/skills/supabase-postgres-best-practices/references/query-partial-indexes.md`). The index shape must let the plan serve the pending list's filter (and ideally its `createdAt, id` ordering, `src/lib/admin/server.ts:69`); the exact columns are settled at spec review.
- **An index supports the promotion lookup.** An index on `account(providerId)` exists (mirrors the ticket's Resolution). The Supabase guidance requires indexes on WHERE and JOIN columns, including the foreign-key side of joins (`.agents/skills/supabase-postgres-best-practices/references/query-missing-indexes.md`); `account.userId` is already indexed (`src/lib/db/schema.ts:99`).
- **EXPLAIN proves both.** After migration, `EXPLAIN` both queries with a seeded user table and confirm index usage (mirrors the ticket's Verification).

## Constraints

- **Migration ships as a drizzle pair.** Change `src/lib/db/schema.ts` and let drizzle generate the migration; commit the new `drizzle/<timestamp>_<slug>/migration.sql` and `snapshot.json` together (repo AGENTS.md source-and-generated rules). Existing migrations follow this pairing, for example `drizzle/20261221231004_fearless_ben_urich/`.
- **Naming follows the schema's convention.** Existing indexes use `<table>_<column>_idx` names (`src/lib/db/schema.ts:75`, `src/lib/db/schema.ts:99`, `src/lib/db/schema.ts:137`).
- **Indexes are added in the schema, not hand-written SQL.** Declare both indexes in the drizzle table definitions (`src/lib/db/schema.ts`) so `drizzle-kit generate` produces them; `pnpm dev` runs `drizzle-kit generate` then `migrate`.
- **Two indexes, nothing more.** This ticket adds exactly the two indexes above. It does not implement VG-010's audit trail or demotion path, even though the ticket's Resolution says to pair with that work.
- **No behavior change in the queries.** `listPendingUsers` and `promoteUser` keep their current filters, joins, and ordering (`src/lib/admin/server.ts:60-72`, `src/lib/admin/server.ts:111-117`); only the physical schema changes.

## Verification

- **No focused `node:test` suite covers schema indexes today**; there is no test file under `src/lib/db/`. The ticket's Verification is a manual runtime check, so no `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` run applies unless the plan adds a suite.
- **EXPLAIN check (mirrors the ticket's Verification):** run `pnpm dev` (Aspire starts Postgres), seed a user table with a mix of approved and unapproved rows plus discord account rows, then through psql run `EXPLAIN` for the pending-list select (`src/lib/admin/server.ts:65-69`) and the promotion match select (`src/lib/admin/server.ts:111-117`). Confirm each plan uses the new index instead of a sequential scan.
- **Migration integrity:** confirm the new `drizzle/` folder contains both `migration.sql` and `snapshot.json`, and that `pnpm dev` applies it cleanly against an existing database.
- **Lint and format:** run `pnpm exec oxlint src/lib/db/schema.ts` and `pnpm exec oxfmt src/lib/db/schema.ts` on the changed file.
