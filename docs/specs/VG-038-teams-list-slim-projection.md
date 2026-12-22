---
kind: spec
ticket: VG-038
verified: 2026-12-21
---

# Slim the teams list projection

**Purpose:** stop shipping each team's full roster JSON to the teams index page, so list payload and serialization cost stop growing with team size. **Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **`listTeams` selects the full roster.** The query is `.select({ id: team.id, name: team.name, roster: team.roster })` (`src/lib/teams/server.ts:61-65`), matching the ticket's citation. `roster` is a `jsonb` column typed as `Roster` (`src/lib/db/schema.ts:127`) — six slots of nested species, moves, notes, EV points, and natures per team.
- **One consumer, fetched eagerly.** `teamsListOptions` wraps `listTeams()` in the query cache (`src/lib/queries.ts:63-69`). The `/teams/` route loader prefetches it without blocking navigation (`src/routes/teams/index.tsx:16-20`), and the page re-reads it with `useQuery` (`src/routes/teams/index.tsx:29-31`, `src/routes/teams/index.tsx:156-171`).
- **The index view uses little of it.** `TeamCard` consumes the roster only for: the populated-slot count (`src/components/teams/TeamCard.tsx:24-26`, `src/components/teams/TeamCard.tsx:45`), species names resolved from each populated slot's `id` (`src/components/teams/TeamCard.tsx:19-22`, `src/components/teams/TeamCard.tsx:45-50`), and thumbnail sprites built from `slot.id`, `slot.shiny`, and `slot.gender` (`src/components/teams/TeamCard.tsx:92-99`). The delete modal receives a `speciesSummary` string built in the card, never the roster (`src/components/teams/TeamCard.tsx:74-80`; `src/components/teams/DeleteTeamModal.tsx:37`).
- **The full roster is fetched where it is actually needed.** Team editing goes through `getTeam`, which normalizes the roster server-side (`src/lib/teams/server.ts:109-150`). The delete action works from the team id alone (`src/lib/teams/server.ts:83-107`).
- **Related ticket VG-005** (`docs/tickets/accepted/05-pkmn-dex-client-bundle.md`) separately removes `@pkmn/dex` from the client bundle; the species name lookups in `TeamCard` (`src/components/teams/TeamCard.tsx:3`, `src/components/teams/TeamCard.tsx:19-22`) are that ticket's scope, not this one.

## Required end state

- **The full roster jsonb leaves the list query.** `listTeams` selects a slimmed projection instead of `team.roster` (mirrors the ticket's Problem and Resolution).
- **The projection carries what the index page reads.** At minimum: team `id` and `name`, plus per populated slot the fields the card renders — species `id`, `shiny`, and `gender` (`src/components/teams/TeamCard.tsx:92-99`). The ticket's Resolution offers "species ids per populated slot, or just id/name/updatedAt"; the exact shape is settled at spec review against the reads cited above.
- **The index page renders identically.** Thumbnails, the populated-slot count, the species summary, and the delete confirmation behave as today (mirrors the ticket's Verification).
- **Full rosters stay lazily fetched.** `getTeam` remains the path that returns the whole roster (mirrors the ticket's Resolution: "fetch the full roster lazily where it is actually needed").

## Constraints

- **Keep the response contract shape.** `listTeams` still returns `{ status: "unauthenticated" }` or `{ status: "ok", teams }` (`src/lib/teams/server.ts:54-68`), and the `currentApprovedUserId` guard stays (`src/lib/teams/server.ts:55-59`).
- **Update the client type with the projection.** `TeamListItem` (`src/components/teams/TeamCard.tsx:7-11`) and `TeamsIndexView`'s `teams` prop (`src/components/teams/TeamsIndexView.tsx:21-22`) change together with the query; the loader prefetch and cache invalidation keep working (`src/routes/teams/index.tsx:18`, `src/routes/teams/index.tsx:60`, `src/routes/teams/index.tsx:93`).
- **One ticket, one problem.** Do not bundle the `@pkmn/dex` client-bundle removal (VG-005) or any editor changes into this ticket.
- **No data model change.** The `team.roster` column keeps its type and content (`src/lib/db/schema.ts:127`); only the list query's projection changes.

## Verification

- **Payload inspection (mirrors the ticket's Verification):** in `pnpm dev`, sign in as an approved user with 10 populated teams, open `/teams`, and inspect the `listTeams` server-fn response in the browser network tools. Confirm the roster JSON is gone and the index page renders as before, including thumbnails and the delete modal summary.
- **Type and build check:** `pnpm build` after the projection change, since `TeamListItem` and the query types change together.
- **Lint and format:** run `pnpm exec oxlint src/lib/teams/server.ts src/components/teams/TeamCard.tsx` and `pnpm exec oxfmt` on the changed files. No existing `node:test` suite covers `listTeams`; if the plan adds one, run it with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` (the `--tsconfig` flag is mandatory).
