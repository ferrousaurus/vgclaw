---
ticket: VG-038
title: "Slim the teams list projection"
---

## Goal

`listTeams` stops shipping each team's full roster jsonb to the teams index
page: it returns team `id`, `name`, and a fixed six-position slim slot
projection carrying only what `TeamCard` renders — per populated slot the
species `id`, `shiny`, and `gender`, and `null` for empty positions. The index
page renders identically, and `getTeam` remains the only full-roster path.
Mirrors the ticket's Resolution and Verification
(`docs/tickets/accepted/38-teams-list-slim-projection.md:21-27`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-038-teams-list-slim-projection.md`:

- `listTeams` selects the full roster:
  `.select({ id: team.id, name: team.name, roster: team.roster })`
  (`src/lib/teams/server.ts:61-65`). `roster` is a jsonb column typed `Roster`
  (`src/lib/db/schema.ts:127`) — six slots of nested species, moves, notes, EV
  points, and natures per team (`src/lib/teams/roster.ts:26`).
- One consumer, fetched eagerly: `teamsListOptions` wraps `listTeams()` in the
  query cache (`src/lib/queries.ts:63-69`); the `/teams/` route loader
  prefetches it without blocking navigation (`src/routes/teams/index.tsx:16-20`),
  the page re-reads it with `useQuery` (`src/routes/teams/index.tsx:29-31`),
  and passes `data.teams` to `TeamsIndexView` (`src/routes/teams/index.tsx:156-171`).
- `TeamCard` consumes the roster only for the populated-slot count
  (`src/components/teams/TeamCard.tsx:24-26`, `src/components/teams/TeamCard.tsx:45`),
  species names resolved from each populated slot's `id`
  (`src/components/teams/TeamCard.tsx:19-22`, `src/components/teams/TeamCard.tsx:47-50`),
  and thumbnail sprites built from `slot.id`, `slot.shiny`, and `slot.gender`
  (`src/components/teams/TeamCard.tsx:92-99`). It renders one mini-slot per
  roster position, including the empty ones
  (`src/components/teams/TeamCard.tsx:92-105`). The delete modal receives a
  `speciesSummary` string built inside the card, never the roster
  (`src/components/teams/TeamCard.tsx:74-80`;
  `src/components/teams/DeleteTeamModal.tsx:37`).
- The full roster is fetched where it is actually needed: `getTeam` normalizes
  the roster server-side (`src/lib/teams/server.ts:109-150`); `deleteTeam`
  works from the team id alone (`src/lib/teams/server.ts:83-107`).

## Implementation steps

1. **Settle the open shape decision.** The ticket offered "species ids per
   populated slot, or just id/name/updatedAt", settled at spec review against
   the reads above: the projection carries `id`, `name`, and a fixed
   six-position `slots` array — `null` for empty positions, and
   `{ id, shiny, gender }` for populated ones, where
   `TeamListSlot = { id: string; shiny: boolean; gender: "M" | "F" | "N" | null }`
   mirrors the stored slot fields (`src/lib/teams/roster.ts:8-24`). Why: the
   card renders an empty mini-slot per null position
   (`src/components/teams/TeamCard.tsx:92-105`), so populated-slots-only would
   lose positions and change the page; and `updatedAt` is read by nothing on
   the index page (`src/components/teams/TeamCard.tsx:36-105` covers every
   read), so carrying it would be dead weight.
2. **Project in SQL, not JS, in `src/lib/teams/server.ts:61-65`.** Replace
   `roster: team.roster` in the select with a drizzle `sql` fragment that
   builds the slim array from the jsonb column — a correlated subquery over
   `jsonb_array_elements(team.roster)` that maps each element to
   `'null'::jsonb` when `s -> 'id'` is null (empty slot), else to
   `jsonb_build_object('id', s -> 'id', 'shiny', s -> 'shiny', 'gender', s -> 'gender')`,
   aggregated with `jsonb_agg` and `coalesce(..., '[]'::jsonb)`, typed as the
   six-position projection from step 1. Why: the spec's end state is that the
   full roster jsonb leaves the list query; a select-then-map keeps
   `team.roster` in the select and ships the whole jsonb out of Postgres,
   which contradicts it. Both case branches return a jsonb value (never SQL
   null), so `jsonb_agg` keeps all six positions in order.
3. **Update the client types together with the query.** Redefine
   `TeamListItem` in `src/components/teams/TeamCard.tsx:7-11` as
   `{ id, name, slots }` and drop the now-unused `Roster` import
   (`src/components/teams/TeamCard.tsx:2`); `TeamsIndexView`'s `teams` prop
   flows from `TeamListItem` (`src/components/teams/TeamsIndexView.tsx:21-22`).
   Why: spec constraint — the query and the client type change together, and
   `pnpm build` must confirm it.
4. **Retarget the `TeamCard` reads.** `getPopulatedSlots` and the mini roster
   iterate `team.slots` instead of `team.roster`
   (`src/components/teams/TeamCard.tsx:24-26`, `:45`, `:92-99`);
   `getSpeciesName` keeps reading `slot.id` (`:19-22`), and the
   species-summary and delete flows are unchanged (`:47-50`, `:74-80`). Why:
   the index page must render identically — thumbnails, the populated-slot
   count, the species summary, and the delete confirmation.
5. **Leave everything else untouched.** The
   `{ status: "unauthenticated" } | { status: "ok", teams }` contract and the
   `currentApprovedUserId` guard (`src/lib/teams/server.ts:54-68`), the loader
   prefetch and cache invalidation (`src/routes/teams/index.tsx:16-20`, `:60`,
   `:93`), and the `team.roster` column's type and content
   (`src/lib/db/schema.ts:127`). VG-005 still owns the `@pkmn/dex`
   client-bundle removal (`src/components/teams/TeamCard.tsx:3`). Why: one
   ticket, one problem — no data model change, no editor changes, no bundled
   work.

## Verification

- Payload inspection (the ticket's Verification) in `pnpm dev`: sign in as an
  approved user with 10 populated teams, open `/teams`, and inspect the
  `listTeams` server-fn response in the browser network tools. Confirm the
  roster JSON is gone — only `id`, `name`, and the slim `slots` projection per
  team — and that the index page renders as before, including thumbnails and
  the delete modal summary.
- Type and build check: `pnpm build` — `TeamListItem` and the query types
  change together.
- Lint and format: `pnpm exec oxlint src/lib/teams/server.ts src/components/teams/TeamCard.tsx src/components/teams/TeamsIndexView.tsx`
  and `pnpm exec oxfmt` on the changed files.
- No existing `node:test` suite covers `listTeams`. If one is added, run it
  with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` — the
  `--tsconfig` flag is mandatory; never the full suite by default.

## Rollback and risks

- **Revert** is restoring `team.roster` in the select and the old
  `TeamListItem`/`TeamCard` reads. No schema change, no migration, no data
  change.
- **Risk: the SQL fragment drifts from the stored shape.** The fragment reads
  `id`, `shiny`, `gender` keys by name; a future roster slot-field rename would
  silently null those fields in the list. `pnpm build` catches type drift, and
  the payload inspection catches value drift; if a field rename lands later,
  update the fragment in the same change.
- **Risk: the projection drops a field the card later needs.** Add it to the
  fragment and the `TeamListSlot` type in one change; do not reintroduce
  `team.roster`.
- **Follow-ups:** VG-005 (`docs/tickets/accepted/05-pkmn-dex-client-bundle.md`) owns the
  `@pkmn/dex` client-bundle removal; anything else discovered becomes a new
  ticket.

## Completion log

Executed on 2026-12-21. Worktree:
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-038-teams-list-slim-projection`.
Branch: `VG-038-teams-list-slim-projection`.

### What changed

- `src/lib/teams/server.ts`: `listTeams` now selects `id`, `name`, and a
  SQL-built six-position `slots` projection from `team.roster`. Each position
  is `null` for an empty slot or `{ id, shiny, gender }` for a populated slot.
  Added exported `TeamListSlot` and `TeamListRoster` types. The response
  contract, auth guard, and ordering did not change.
- `src/components/teams/TeamCard.tsx`: `TeamListItem` now carries `slots`
  instead of `roster`. The populated-slot count, species summary, and mini
  roster thumbnails read `slots`. The species name lookup still reads
  `slot.id`, and the delete flow still receives the built summary string.
- `docs/tickets/accepted/38-teams-list-slim-projection.md`: status changed from
  `defined` to `in-progress`, then to `completed` after verification passed.
- Added this plan and its spec under `docs/` in the worktree so the completion
  log travels with the change.
- No schema, migration, route, cache, editor, or `@pkmn/dex` changes.

### Deviations

- **Worktree creation:** `opencode.worktree_create` created a worktree for the
  old `vgclaw-opencode` repository, not VGClaw, so the worktree did not contain
  the cited files. That wrong-repository worktree was left untouched. The
  correct worktree was created from the VGClaw repository at
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-038-teams-list-slim-projection`
  on branch `VG-038-teams-list-slim-projection`.
- **Build environment:** `pnpm build` failed on its first run because Varlock
  correctly rejected missing required environment variables. The second run
  supplied non-secret dummy values only for the build process. No `.env*` file
  from the main checkout was read or copied.
- **Payload inspection:** the plan's browser sign-in flow needs Discord OAuth
  credentials. Instead, a throwaway Postgres 17 container (`vg038-teams-list-pg`,
  port 55438) was started, `pnpm db:migrate` was applied, and one approved
  user, one session, and ten fully populated teams were seeded. Teams stored
  full nested rosters (abilities, moves, items, natures, notes, stats) to prove
  those fields leave the response. `pnpm exec vite --port 5178 --strictPort`
  served the app, and headless Chrome opened `/teams` with a signed session
  cookie for the seeded user. The container, dev server, and Chrome were
  stopped and removed after inspection.

### Verification evidence

| Command or check                                                                                                                                                                                                                                                     | Result  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payload inspection                                                                                                                                                                                                                                                   | Passed  | The `/teams` SSR payload and hydrated response contained 10 teams, each with `id`, `name`, and a six-position `slots` array. Every populated slot object had exactly the keys `id`, `shiny`, and `gender`; empty positions were `null`; every array had length 6. Searches for seeded roster values (nickname notes, item, move, ability, and nature IDs) and for the `roster` key found none in the payload. The page rendered 10 cards with 33 mini sprites, 27 empty slots, and slot badges matching the seed. The delete modal showed `Incineroar` for Team 01 and `Gholdengo, Pelipper, Archaludon, Basculegion, Farigiraf, Kingambit` for Team 06. |
| `DATABASE_URL='postgres://vgclaw:vgclaw@127.0.0.1:55438/vgclaw' pnpm db:migrate`                                                                                                                                                                                     | Exit 0  | Migrations applied to the throwaway database.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `DATABASE_URL='postgres://vgclaw:vgclaw@127.0.0.1:5432/vgclaw' REDIS_URL='redis://127.0.0.1:6379' BETTER_AUTH_SECRET='build-only-not-a-secret' BETTER_AUTH_URL='http://localhost:5173' DISCORD_CLIENT_ID='build-only' DISCORD_CLIENT_SECRET='build-only' pnpm build` | Exit 0  | TypeScript and Vite client/server builds passed. Only pre-existing route-file warnings appeared.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `pnpm exec oxlint src/lib/teams/server.ts src/components/teams/TeamCard.tsx src/components/teams/TeamsIndexView.tsx`                                                                                                                                                 | Exit 0  | No lint findings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `pnpm exec oxfmt --check src/lib/teams/server.ts src/components/teams/TeamCard.tsx` and `pnpm exec oxfmt src/lib/teams/server.ts src/components/teams/TeamCard.tsx`                                                                                                  | Exit 0  | Both changed source files were already formatted; formatting run made no changes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `node:test` for `listTeams`                                                                                                                                                                                                                                          | Not run | No existing suite covers `listTeams`, and no new suite was added.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

### Result

Every verification check passed. Ticket status is `completed`. The branch is
left in the worktree for the developer's review; it has not been merged,
rebased, or accepted.
