---
kind: spec
ticket: VG-005
verified: 2026-12-21
---

# Remove @pkmn/dex from the client bundle

**Purpose:** this spec grounds ticket VG-005 against the current code so you can
review the required end state before planning. It covers the client bundle only;
the server-side dataset is VG-036's problem.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** 2026-12-21.

## Current behavior

**The package.** `@pkmn/dex` inlines all-generation data (`data/abilities.json`,
`data/learnsets.json`, and more) in a single module that tree-shaking cannot
split; the ticket's evidence records `node_modules/@pkmn/dex/build` at 51 MB
(ticket VG-005, Problem). The app depends on `@pkmn/dex@^0.11.2`
(`package.json:26`). No Vite or TypeScript setting excludes it from the client
bundle (`vite.config.ts:7-21`; `tsconfig.json` maps `@pkmn/mods/*` only, at
`tsconfig.json:5`).

**Client files that import Dex today.** The ticket cites
`src/routes/teams/index.tsx:8-9` and `src/components/teams/PartySlotCard.tsx:52`.
Both citations have drifted: the route file no longer imports Dex (its lines 8-9
now import query keys and `teamsListOptions`, `src/routes/teams/index.tsx:8-9`),
and `PartySlotCard.tsx:52` is a props destructure line. The Dex usage moved:

- `src/components/teams/TeamCard.tsx:3` imports `Dex`, and `getSpeciesName` at
  `TeamCard.tsx:19-22` calls `Dex.species.get(slot.id)` for display names.
  `TeamCard` renders on the `/teams` route through `TeamsIndexView`
  (`src/components/teams/TeamsIndexView.tsx:2,5,69` →
  `src/routes/teams/index.tsx:159`).
- `src/components/teams/party-slot-helpers.ts:3` imports `Dex`. It builds
  `natureOptions` at module scope from `Dex.natures.all()`
  (`party-slot-helpers.ts:28-32`) and calls `Dex.species.get` /
  `Dex.natures.get` at `party-slot-helpers.ts:52,100,119,129,154,184`.

**Who pulls those files into the client.** `PartySlotCard.tsx` value-imports
helpers and re-exports `natureOptions` (`src/components/teams/PartySlotCard.tsx:14,33,40`).
`SlotSkillsDrawer`, `SlotHeaderRow`, `SlotMovesGrid`, `SlotStatsBar`, and
`SlotTraitsMenus` also value-import from `party-slot-helpers.ts`
(`src/components/teams/SlotSkillsDrawer.tsx:4,8`; `SlotHeaderRow.tsx:9`;
`SlotMovesGrid.tsx:7`; `SlotStatsBar.tsx:4`; `SlotTraitsMenus.tsx:8`).

**Drift beyond the ticket's file list.** Three more client-reachable files
import Dex. `src/lib/teams/identifiers.ts:1` imports `Dex` and pins
`Dex.forGen(9)` at `identifiers.ts:26`; `party-slot-helpers.ts:1` value-imports
`getRosterReference` from it. `src/lib/teams/champions-species.ts:2` imports
`Dex`; `SpeciesSpriteSelect.tsx:6` value-imports `getChampionsSpeciesOptions`
from it. `src/lib/teams/showdown.ts:1` imports `Dex` (and `@pkmn/sets` at
`showdown.ts:2`); the client import/export modals value-import it
(`src/components/teams/use-team-export-modal.ts:2`,
`use-team-import-modal.ts:2`). The spec must cover these too, or the chunk
still ships the dataset.

**Sprites.** `@pkmn/img` supplies sprite URLs, separate from Dex:
`TeamCard.tsx:4,93-99` and `party-slot-helpers.ts:4,161-178,188-194`.

**Server-side Dex usage (out of scope).**
`src/lib/teams/advisor-tools/data.ts:10,90` runs server-side behind the
`/api/chat` route (import chain verified by ticket VG-036); VG-036 covers
deferring its dataset build. `champions-species.ts` and `showdown.ts` are the
opposite case: the client reaches both (see the drift note above), so they
belong to this ticket's scope, not VG-036's.

## Required end state

Each item mirrors the ticket's Resolution or Verification section.

1. **Static derived JSON.** The small client-facing data ships as static JSON
   generated at build time: species id → display name, nature options, and
   sprite ids (ticket Resolution). This mirrors the Problem statement: the
   client needs species names, natures, and sprite URLs — nothing more.
2. **No Dex in the teams chunk.** The teams route client chunk contains no
   `@pkmn/dex` data, proven by a before/after chunk-size comparison of
   `pnpm build` output (ticket Verification, first bullet).
3. **Names still render.** The teams index still shows species display names
   where `TeamCard` renders them (`TeamCard.tsx:19-22,47-50`) (ticket
   Verification, second bullet).
4. **Natures still render.** The editor's nature select still lists options;
   `SlotSkillsDrawer.tsx:56` feeds `natureOptions` into its `Select`.
5. **Keep `@pkmn/img` or replace it.** `@pkmn/img` stays if it works without
   Dex; otherwise a sprite-URL lookup table replaces it (ticket Resolution).

## Constraints

- **Scope limit.** One ticket, one problem: the client bundle. The
  advisor's server-side dataset stays untouched
  (`src/lib/teams/advisor-tools/data.ts:10`); VG-036 owns its cold-start cost.
- **Coordinate with VG-036 and VG-042.** VG-036 makes the server dataset lazy;
  VG-042 code-splits the chat UI. Choose a generation mechanism that survives
  both, and do not pre-empt either ticket's work.
- **Preserve behavior contracts.** `natureOptions` keeps its `value`/`label`
  shape (`party-slot-helpers.ts:28-32`); sprite URLs keep their
  `Sprites.getPokemon(..., { gen: "gen5", shiny, gender })` inputs
  (`party-slot-helpers.ts:188-194`, `TeamCard.tsx:94-98`).
- **Reference-data consistency.** `getUnavailableReferences` flags ids that no
  longer resolve (`party-slot-helpers.ts:70-89`); static JSON must resolve the
  same id set the server writes, or saved rosters show false "reference data
  unavailable" alerts (`PartySlotCard.tsx:121-126`).
- **No generated-file edits.** `src/clients/pokeapi/` is generated; if the
  species list comes from there, configure it at call sites.

## Verification

- **Build check.** Run `pnpm build`. Compare the teams route chunk before and
  after: no dex data remains. Record both chunk sizes in the ticket.
- **Focused suites.** `pnpm exec tsx --test --tsconfig tsconfig.app.json
  src/components/teams/PartySlotCard.test.tsx` (the `--tsconfig` flag is
  mandatory). Extend or add assertions there if helper inputs change.
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>` on every touched file.
- **Manual checks.** Start `pnpm dev`. Open `/teams`: species names render on
  each card and the mini-roster sprites load. Open a team editor: the nature
  select lists options with plus/minus labels, and selecting a species fills
  gender and sprite as before.
