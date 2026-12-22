---
ticket: VG-041
title: "Add indexes for the admin pending list and promotion lookup"
---

## Goal

The two admin filtering queries that no index supports — the pending-approval
list and the Discord promotion match — get their indexes: a partial index on
`user` filtered to `approved = false` and an index on `account(providerId)`,
shipped as a committed drizzle migration pair, with `EXPLAIN` confirming both
queries use them. Mirrors the ticket's Resolution and Verification
(`docs/tickets/accepted/41-admin-lookup-indexes.md:24-28`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-041-admin-lookup-indexes.md`:

- The pending list filters an unindexed column. `listPendingUsers` runs
  `.where(eq(user.approved, false))` ordered by `createdAt`, then `id`
  (`src/lib/admin/server.ts:65-69`). `approved` is a plain boolean column
  (`src/lib/db/schema.ts:29`); the `user` table's only constraint is the theme
  check (`src/lib/db/schema.ts:20-39`, check at `:38`). No index covers
  `approved`.
- The promotion lookup filters an unindexed column. `promoteUser` joins
  `account` and filters
  `account.providerId = 'discord' and lower(user.discordUsername) = <username>`
  (`src/lib/admin/server.ts:111-117`). The `account` table carries only
  `account_userId_idx` (`src/lib/db/schema.ts:78-100`, index at `:99`);
  `providerId` (`src/lib/db/schema.ts:83`) is unindexed.
- The rest is already indexed, as the ticket records: `session_userId_idx`
  (`src/lib/db/schema.ts:75`), `account_userId_idx` (`src/lib/db/schema.ts:99`),
  `team_userId_idx` (`src/lib/db/schema.ts:137`), and
  `team_chat_teamId_updatedAt_idx` (`src/lib/db/schema.ts:156`).
- The ticket calls this latent, not urgent: both tables are small today, and
  the cost grows with user count (`docs/tickets/accepted/41-admin-lookup-indexes.md:21`).

## Implementation steps

1. **Declare the partial index for the pending list in
   `src/lib/db/schema.ts` (touches `src/lib/db/schema.ts` — see the migration
   rule in step 4).** Add to the `user` table's index array
   (`src/lib/db/schema.ts:38`): `index("user_approved_idx").on(table.createdAt,
   table.id).where(sql`${table.approved} = false`)`. Why this shape, per the
   Supabase Postgres guidance: the query consistently filters the same
   condition, so a partial index on `approved = false` is smaller and faster
   for exactly that query
   (`.agents/skills/supabase-postgres-best-practices/references/query-partial-indexes.md`);
   indexing `(createdAt, id)` inside the partial index lets Postgres serve the
   filter and the `orderBy(asc(createdAt), asc(id))` from one index scan
   without a sort, with range/order columns after the equality predicate
   (`.agents/skills/supabase-postgres-best-practices/references/query-composite-indexes.md`).
   The name follows the schema's `<table>_<column>_idx` convention
   (`src/lib/db/schema.ts:75`, `:99`), named for the predicate column. This
   settles the spec's "exact columns settled at spec review" question.
2. **Declare the promotion-lookup index in `src/lib/db/schema.ts`.** Add to the
   `account` table's index array (`src/lib/db/schema.ts:99`):
   `index("account_providerId_idx").on(table.providerId)`. Why: Postgres needs
   an index on WHERE and JOIN columns, including the foreign-key side of joins
   (`.agents/skills/supabase-postgres-best-practices/references/query-missing-indexes.md`);
   `providerId = 'discord'` is the promotion match's filter
   (`src/lib/admin/server.ts:116`), and the join column `account.userId` is
   already indexed (`src/lib/db/schema.ts:99`). A plain (non-partial) index
   matches the ticket's Resolution wording, "an index on account(providerId)"
   (`docs/tickets/accepted/41-admin-lookup-indexes.md:25`), and keeps the index usable
   by future provider-scoped queries.
3. **Change nothing else.** `listPendingUsers` and `promoteUser` keep their
   current filters, joins, and ordering (`src/lib/admin/server.ts:60-72`,
   `src/lib/admin/server.ts:111-117`); VG-010's audit trail and demotion path
   are not implemented here (`docs/tickets/defined/10-admin-audit-trail-and-demotion.md`).
   Why: the spec constraints — two indexes, nothing more; only the physical
   schema changes.
4. **Generate and commit the migration as a drizzle pair.** Changing
   `src/lib/db/schema.ts` triggers the repo's migration rule (AGENTS.md,
   source-and-generated): drizzle's `migration.sql` and `snapshot.json` are
   generated together and committed together — exactly how existing migrations
   ship, for example `drizzle/20261221231004_fearless_ben_urich/`. Run
   `pnpm dev` (Aspire starts Postgres, runs `drizzle-kit generate` then
   `migrate`) and check for the new `drizzle/` folder; or run
   `pnpm exec drizzle-kit generate` standalone, which requires `DATABASE_URL`
   because `drizzle.config.ts` reads it on load (`drizzle.config.ts:3-7`). The
   generated `migration.sql` must contain exactly the two `CREATE INDEX`
   statements. Commit the new `drizzle/<timestamp>_<slug>/migration.sql` and
   `snapshot.json` together in this ticket's change.

## Verification

- No focused `node:test` suite covers schema indexes today — there is no test
  file under `src/lib/db/` — so no `pnpm exec tsx --test --tsconfig
  tsconfig.app.json <files>` run applies unless a suite is added; the ticket's
  Verification is a manual runtime check.
- EXPLAIN check (the ticket's Verification): run `pnpm dev` (Aspire starts
  Postgres), seed a user table with a mix of approved and unapproved rows plus
  discord account rows, then through psql run `EXPLAIN` for the pending-list
  select (`src/lib/admin/server.ts:65-69`) and the promotion match select
  (`src/lib/admin/server.ts:111-117`). Confirm each plan uses the new index
  instead of a sequential scan — the pending-list plan should also avoid an
  explicit sort step, which is what the `(createdAt, id)` column order buys.
- Migration integrity: confirm the new `drizzle/` folder contains both
  `migration.sql` and `snapshot.json`, and that `pnpm dev` applies it cleanly
  against an existing database.
- Lint and format: `pnpm exec oxlint src/lib/db/schema.ts` and
  `pnpm exec oxfmt src/lib/db/schema.ts`. Because a source file changed, run
  `pnpm lint` before finishing.

## Rollback and risks

- **Revert** is dropping the two index declarations from
  `src/lib/db/schema.ts`, generating a follow-up migration (or reverting the
  migration pair as one commit — both files move together), and re-running
  `pnpm dev` so the indexes are dropped. The queries never changed, so no
  application revert is needed.
- **Risk: the partial index misses the sort.** If `EXPLAIN` still shows a sort
  node for the pending list, the `(createdAt, id)` column order or the
  predicate form is the thing to check — the fix stays inside step 1's
  declaration, never in the query.
- **Risk: index-name collisions on regeneration.** Drizzle names the migration
  folder by timestamp; if a stale `drizzle/` folder lingers, delete it and
  regenerate so the pair stays consistent.
- **Follow-up:** VG-010 (`docs/tickets/defined/10-admin-audit-trail-and-demotion.md`)
  owns the audit trail and demotion path; pair it with these indexes when it
  runs, and file anything else discovered as a new ticket.

## Completion log

Completed 2026-12-21.

### What changed

- `src/lib/db/schema.ts` now declares two indexes:
  `user_approved_idx` on `user(createdAt, id)` with the condition
  `approved = false`, and `account_providerId_idx` on `account(providerId)`.
- `drizzle/20261222012811_great_lord_hawal/` contains the generated migration
  pair: `migration.sql` with the two `CREATE INDEX` statements and
  `snapshot.json`.
- `docs/tickets/accepted/41-admin-lookup-indexes.md` moved from `defined` to
  `in-progress`, then to `completed` after verification passed.

`listPendingUsers` and `promoteUser` did not change.

### Deviations

- `pnpm dev` was not run. The main checkout already has Aspire containers
  running, so starting Aspire from this worktree could share or collide with
  that database. Verification used a throwaway `postgres:17-alpine` Docker
  container with a scratch volume instead. The new migration applied cleanly
  to a scratch database that already held all earlier migrations.
- `opencode.worktree_create` created a worktree in the wrong repository
  (`vgclaw-opencode`). A git worktree was created in the `vgclaw` repository
  at
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-041-admin-lookup-indexes`,
  and the session was moved there.

### Verification evidence

- `pnpm exec oxlint src/lib/db/schema.ts` — exit 0.
- `pnpm exec oxfmt src/lib/db/schema.ts` — exit 0.
- `pnpm lint` — exit 0.
- `DATABASE_URL=<scratch postgres> pnpm exec drizzle-kit generate --config=drizzle.config.ts`
  — exit 0. It produced
  `drizzle/20261222012811_great_lord_hawal/migration.sql` and `snapshot.json`.
- `DATABASE_URL=<scratch postgres> pnpm exec drizzle-kit migrate` on a scratch
  database with all earlier migrations — exit 0. Both new indexes were absent
  before this run and present after it.
- `EXPLAIN (COSTS OFF)` in psql against seeded data (20,000 users, 200 of them
  pending; 20,000 accounts, 100 Discord accounts):
  - Pending list: `Index Scan using user_approved_idx on "user"`. The plan had
    no sort step.
  - Promotion lookup: `Index Scan using "account_providerId_idx" on account`
    with `Index Cond: (provider_id = 'discord'::text)`. The `user` side used a
    sequential scan because no index covers `lower(user.discord_username)`;
    that is outside this ticket's scope.
