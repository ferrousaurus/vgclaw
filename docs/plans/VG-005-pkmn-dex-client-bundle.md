---
ticket: VG-005
title: "Remove @pkmn/dex from the client bundle"
---

## Goal

The `/teams` route's client chunks contain no `@pkmn/dex` data, proven by a
before/after `pnpm build` chunk-size comparison, while species display names,
nature options, and sprites render exactly as they do today. The small
client-facing data ships as static JSON generated at build time.

## Current behavior

`@pkmn/dex` inlines all-generation data (`data/abilities.json`,
`data/learnsets.json`, and more) in one module that tree-shaking cannot split;
the ticket's evidence records `node_modules/@pkmn/dex/build` at 51 MB. The app
depends on `@pkmn/dex@^0.11.2` (`package.json:26`). No Vite or TypeScript
setting excludes it from the client bundle (`vite.config.ts:7-21`;
`tsconfig.json:5` maps `@pkmn/mods/*` only).

The ticket's two cited client imports have both drifted. The route file no
longer imports Dex — `src/routes/teams/index.tsx:8-9` imports query keys and
`teamsListOptions` — and `PartySlotCard.tsx:52` is a props destructure line.
The Dex usage lives in five files today (verified 2026-12-21):

- `src/components/teams/TeamCard.tsx:3` imports `Dex`; `getSpeciesName` at
  `TeamCard.tsx:19-22` calls `Dex.species.get(slot.id)` for display names. It
  renders on `/teams` through `TeamsIndexView`
  (`src/components/teams/TeamsIndexView.tsx:2,5,69` →
  `src/routes/teams/index.tsx:159`).
- `src/components/teams/party-slot-helpers.ts:3` imports `Dex`. It builds
  `natureOptions` at module scope from `Dex.natures.all()`
  (`party-slot-helpers.ts:28-32`) and calls `Dex.species.get` /
  `Dex.natures.get` at `party-slot-helpers.ts:52,100,119,129,154,184`. Five
  slot components value-import from it
  (`SlotSkillsDrawer.tsx:4,8`; `SlotHeaderRow.tsx:9`; `SlotMovesGrid.tsx:7`;
  `SlotStatsBar.tsx:4`; `SlotTraitsMenus.tsx:8`), and
  `PartySlotCard.tsx:14,33,40` re-exports `natureOptions`.
- `src/lib/teams/identifiers.ts:1` imports `Dex` and pins `Dex.forGen(9)` at
  `identifiers.ts:26`; `party-slot-helpers.ts:1` value-imports
  `getRosterReference` from it.
- `src/lib/teams/champions-species.ts:2` imports `Dex`;
  `SpeciesSpriteSelect.tsx:6` value-imports `getChampionsSpeciesOptions` from
  it.
- `src/lib/teams/showdown.ts:1-2` imports `Dex` and `@pkmn/sets`; the
  export/import modal hooks value-import it
  (`src/components/teams/use-team-export-modal.ts:2`,
  `use-team-import-modal.ts:2`).

A `grep` over `src/` confirms these are the only client-reachable `@pkmn/dex`
imports; `src/lib/teams/advisor-tools/data.ts:10,90` runs server-side behind
`/api/chat` and is VG-036's scope. Sprites come from `@pkmn/img`, a separate
package (`TeamCard.tsx:4,93-99`; `party-slot-helpers.ts:4,161-178,188-194`).

## Implementation steps

Run each step in the ticket's worktree and commit after each numbered step.

1. **Record the baseline.** Run `pnpm build` and record the size of the
   chunk(s) carrying the `/teams` route (match them in the build output or
   `dist` manifest by grepping for `TeamCard` code). Why: the ticket's proof
   is a before/after chunk-size comparison, and the numbers go in the ticket.

2. **Add the generator script.** New file
   `scripts/generate-dex-client-data.ts` (create the directory), run with
   `pnpm exec tsx scripts/generate-dex-client-data.ts`. It imports
   `{ Dex }` from `@pkmn/dex` — Node-side only, never bundled — takes
   `Dex.forGen(9)`, and writes `src/lib/teams/data/dex-gen9.json` containing:

   - species: every entry of `dex.species.all()` with `id`, `name`,
     `baseSpecies`, `baseStats`, `gender`, `forme`, `battleOnly`,
     `otherFormes`;
   - natures: `id`, `name`, `plus`, `minus`;
   - abilities, items, moves, types: `id`, `name`;
   - aliases: the `dex.data.Aliases` table (`@pkmn/dex` exposes it on
     `ModdedDex.data`, `node_modules/@pkmn/dex/build/index.d.ts:381-383`).

   Why these fields: they are exactly what the client reads (steps 4-8) plus
   `baseStats`, which `@pkmn/sets`' `Data` species shape requires
   (`node_modules/@pkmn/sets/build/sets.d.ts:24-38`). Why static and
   committed: the ticket Resolution requires static derived JSON generated at
   build time; a committed file survives VG-036 (server dataset goes lazy)
   and VG-042 (chat UI code-splitting) untouched, and regeneration is needed
   only when `@pkmn/dex` bumps. Decision: run it via `pnpm exec`, not a new
   `package.json` script — one file to review, and the ticket's scope is the
   bundle, not build tooling. Check: the script runs clean and the commit
   contains only the two new files.

3. **Add the accessor module.** New file `src/lib/teams/dex-reference.ts`,
   importing the JSON from step 2 and exporting:

   - `getSpecies(idOrName)` returning `{ exists, id, name, baseSpecies,
     baseStats, gender, forme, battleOnly, otherFormes }` with an
     `exists: false` singleton for misses, mirroring how `Dex.species.get`
     behaves today (`TeamCard.tsx:19-22`, `party-slot-helpers.ts:184-185`);
   - `getNature`, `getAbility`, `getItem`, `getMove`, `getType` with the same
     `exists` pattern;
   - `listNatures()` — the source for `natureOptions`;
   - `getShowdownData()` returning an object that satisfies `@pkmn/sets`'s
     `Data` interface (`node_modules/@pkmn/sets/build/sets.d.ts:10-39`):
     `gen: 9` and `DataTable`-shaped `abilities`/`items`/`moves`/`natures`/
     `species` whose `get(name)` normalizes the input with `toID` (the same
     normalization `@pkmn/sets` uses, `sets.d.ts:40`) and falls back through
     the alias map before reporting a miss. `modid` stays unset: `exportSlot`
     never writes `teraType`, so `exportSet`'s champions branch
     (`node_modules/@pkmn/sets/build/index.mjs:159`) cannot trigger either
     way.

   Why one module: a single import site keeps the JSON inside the teams chunk
   and keeps the server path (`advisor-tools`) on `@pkmn/dex` directly, which
   VG-036 owns.

4. **Move `identifiers.ts` off Dex.** `src/lib/teams/identifiers.ts:1,26`:
   drop the `@pkmn/dex` import and the module-scope `Dex.forGen(9)`; back the
   five lookup tables in `getRosterReference` (`identifiers.ts:10-18`) with
   the accessor's `getSpecies`/`getNature`/`getAbility`/`getItem`/`getMove`.
   Why: client-reachable via `party-slot-helpers.ts:1`, feeding the
   "Reference data unavailable" alert at `PartySlotCard.tsx:121-126` — one of
   the three imports beyond the ticket's original list. Check:
   `PartySlotCard.test.tsx` still passes (it exercises
   `getUnavailableReferences`).

5. **Move `party-slot-helpers.ts` off Dex.**
   `src/components/teams/party-slot-helpers.ts:3`: drop the import. Derive
   `natureOptions` (`:28-32`) from `listNatures()`, keeping the exact
   `value`/`label` shape and the plus/minus label formatting. Replace the
   `Dex.species.get` / `Dex.natures.get` calls at `:52,100,119,129,154,184`
   with accessor calls. Keep `Sprites` from `@pkmn/img`
   (`:4,161-178,188-194`) — verified it has no runtime dependency on Dex
   (`node_modules/@pkmn/img/package.json` declares no `dependencies`), so the
   ticket's "keep `@pkmn/img` if it works without Dex" branch applies. Why:
   this file is the hub five slot components import from, so it is what pins
   Dex into the teams chunk.

6. **Move `TeamCard.tsx` off Dex.** `src/components/teams/TeamCard.tsx:3`:
   drop the import; `getSpeciesName` (`:19-22`) calls the accessor's
   `getSpecies`. Keep `Sprites` (`:4,93-99`).

7. **Move `champions-species.ts` off Dex.** `src/lib/teams/champions-species.ts:2`:
   drop the `Dex` import (move the `Species`-shaped type to the accessor or a
   local structural type); the module-scope `Dex.forGen(9)` (`:31`) and the
   `dex.species.get` calls at `:7,10,22` become accessor calls. Keep
   `FormatsData` from `@pkmn/mods/champions` (`:3`) — that is the mods
   package, not the dex dataset. Why: client-reachable via
   `SpeciesSpriteSelect.tsx:6` — the second extra import. Check:
   `champions-species.test.ts` passes unchanged.

8. **Move `showdown.ts` off Dex.** `src/lib/teams/showdown.ts:1`: drop the
   import. The direct `dex.*` lookups throughout (`:116-391`) become accessor
   calls; the `Data` argument passed to `Teams.importTeams` (`:63`) and
   `Team.export` (`:37`) becomes `getShowdownData()`. Keep `@pkmn/sets` as a
   dependency — only its `data` argument changes. Why: the export/import
   modal hooks value-import this module (`use-team-export-modal.ts:2`,
   `use-team-import-modal.ts:2`), making it client-reachable — the third
   extra import; without it the 51 MB dataset still ships. Check: after steps
   4-8, `grep -rn "@pkmn/dex" src/components src/lib/teams` shows only
   `advisor-tools/` hits (`data.ts:10` plus the metadata strings in
   `advisor-tool-definitions.ts` and `data-metadata.ts`, which are
   descriptions, not imports).

9. **Leave `package.json` untouched.** `@pkmn/dex` stays a dependency:
   `src/lib/teams/advisor-tools/data.ts:10` still imports it server-side, and
   VG-036 owns that dataset's cold-start cost. The generator script reads it
   from `node_modules` at generation time. Why stated: the executor may be
   tempted to drop the dependency once the client stops importing it.

10. **Prove the bundle.** Run `pnpm build`. Record the teams-route chunk
    sizes and compare against step 1's baseline — the drop should be tens of
    MB, and the recorded numbers go in the ticket. Then inspect the built
    assets: pick a long string that exists only in `@pkmn/dex`'s learnset
    data (from `node_modules/@pkmn/dex/build/learnsets-*.js`), confirm it
    appears in neither `src/` nor the new JSON, and `grep` the emitted
    `dist/` assets for it — it must be absent. Decision: the marker is chosen
    empirically at execution time rather than named here, because the right
    marker depends on the bundler's serialization; if a candidate marker
    turns out to appear in the app's own source, pick another and note the
    choice in the ticket.

11. **Manual runtime checks.** Start `pnpm dev`. Open `/teams`: species names
    render on each card and the mini-roster sprites load. Open a team editor:
    the nature select lists options with plus/minus labels; selecting a
    species fills gender and sprite as before; the appearance menu still
    offers Standard/Shiny; stat segments still show +/- modifiers. Export a
    team through the export modal and re-import the text through the import
    modal.

## Verification

- `pnpm build` — before step 2 (baseline) and after step 8; record both
  teams-route chunk sizes in the ticket.
- Marker grep over `dist/` assets — after step 10, the learnset marker must
  be absent.
- Focused suites — the `--tsconfig` flag is mandatory:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json \
    src/components/teams/PartySlotCard.test.tsx \
    src/lib/teams/showdown.test.ts \
    src/lib/teams/champions-species.test.ts
  ```

- `pnpm lint` — source files changed.
- `pnpm exec oxfmt <changed files>` — on every touched file.
- Manual checks — step 11's `pnpm dev` walk-through.

## Rollback and risks

- **Revert path.** One worktree branch; commit after each step so review can
  bisect. A full revert restores the five Dex imports and the 51 MB chunk.
  The new files (`scripts/generate-dex-client-data.ts`,
  `src/lib/teams/data/dex-gen9.json`, `src/lib/teams/dex-reference.ts`) are
  additive and can be deleted independently.
- **Static JSON vs. server-written ids.** If the static table fails to
  resolve an id the server wrote, saved rosters show false "Reference data
  unavailable" alerts (`PartySlotCard.tsx:121-126`). The generator emits the
  full gen-9 table from the same `@pkmn/dex` version the server imports, so
  the sets match today; the containment is the focused suites plus the
  manual editor walk-through.
- **Name and alias resolution drift.** Showdown import accepts display
  names; a missed alias makes previously working imports fail.
  `showdown.test.ts` is the containment.
- **A future import re-pins the dataset.** Any new client import of
  `@pkmn/dex` ships the 51 MB again; the marker grep is the tripwire, but it
  is manual.
- **Follow-up tickets to file (not folded in):** (a) regenerate the static
  JSON automatically when `@pkmn/dex` or `@pkmn/mods` bumps, so the static
  table cannot drift from the server's dataset (pairs with VG-036);
  (b) after VG-036 lands, consider a server-only import surface for
  `@pkmn/dex` so a client import fails at review time rather than in the
  bundle.

## Completion log

Executed 2026-12-21 on branch `VG-005-pkmn-dex-client-bundle` in the manual
worktree `vgclaw.worktrees/VG-005-pkmn-dex-client-bundle`.

### What changed

- Added `scripts/generate-dex-client-data.ts`. It reads `Dex.forGen(9)` in Node and writes `src/lib/teams/data/dex-gen9.json` with the client-facing species, natures, abilities, items, moves, types, and aliases tables.
- Added `src/lib/teams/dex-reference.ts`. It imports the generated JSON once and exports `getSpecies`, `getNature`, `getAbility`, `getItem`, `getMove`, `getType`, `listNatures`, and `getShowdownData`. Lookups normalize ids with the same `toID` rule and fall back through the generated alias table. Misses return shared `exists: false` singletons.
- Updated `src/lib/teams/identifiers.ts`. `getRosterReference` now uses the accessor instead of `Dex.forGen(9)`.
- Updated `src/components/teams/party-slot-helpers.ts`. `natureOptions` comes from `listNatures()`, and species and nature lookups use the accessor. `@pkmn/img` sprites are unchanged.
- Updated `src/components/teams/TeamCard.tsx`. `getSpeciesName` uses the accessor.
- Updated `src/lib/teams/champions-species.ts`. Species lookups and the `Species` type now use the accessor and its `SpeciesReference` type; `FormatsData` still comes from `@pkmn/mods/champions`.
- Updated `src/lib/teams/showdown.ts`. All lookups use the accessor, and the `Data` argument to `Team.export` and `Teams.importTeams` is `getShowdownData()`. `@pkmn/sets` is unchanged.
- `package.json` was not changed. `@pkmn/dex` remains a dependency for the server-side advisor dataset.
- Updated the ticket status from `defined` to `in-progress`, then to `completed`, and recorded the before and after bundle measurements and the marker proof.

### Deviations and why

- **Generated tables clean up two runtime quirks.** The runtime `dex.data.Aliases` object also exposes a `default` member that repeats the whole table as an object; the generator keeps only string entries. `dex.moves.all()` returns 954 entries but only 938 ids because Hidden Power type placeholders all normalize to `hiddenpower`; the generator keeps the first entry per id (the base Hidden Power) and the accessor maps any `hiddenpower`-prefixed move name to `hiddenpower` and applies the item `-berry` fallback that `@pkmn/dex` uses. Without this, the generated JSON had duplicate move ids and the existing Hidden Power import test failed.
- **Showdown data misses are objects, not undefined.** The existing import path reads `.name` from `data.species.get(...)` even on a miss; `@pkmn/dex` returned a miss object with a lowercased name, so the existing test expects `unknown species "notamon"`. The `getShowdownData()` tables return normalized `exists: false` objects on misses to keep that behavior; the plain accessor functions still return the shared miss singletons.
- **Focused accessor type tweak.** `SpeciesReference.gender` is typed as `"M" | "F" | "N"` so `createRosterSlot` keeps its roster schema type without a cast.
- **Bundle drop is smaller than the plan guessed.** The minified shared chunk fell from 1,981.71 kB to 538.61 kB (down 1.44 MB) and the 3,199.53 kB lazy learnsets chunk is no longer emitted, for 4.64 MB less client JavaScript in total. The plan's "tens of MB" referred to the 51 MB on-disk package; the bundler had already minified and split the package. The marker proves no learnset data remains.
- **Formatting touched the generated JSON.** `pnpm exec oxfmt` compacted short arrays in `dex-gen9.json`; `pnpm build` was re-run after formatting with the same chunk sizes.
- **Manual browser walk-through not run.** It needs a running Aspire stack, real Discord OAuth credentials, and an approved signed-in account. This lane created a gitignored `.env.local` with non-secret placeholders so `pnpm build` could validate env vars; that placeholder cannot sign in. The developer should run step 11 during accept review.
- **Follow-up tickets from the risks section were not filed.** Regenerating the static JSON on `@pkmn/dex` or `@pkmn/mods` bumps and a later server-only import surface after VG-036 remain for the developer or a separate grooming pass.

### Verification evidence

- `pnpm build` (baseline before changes) — exit 0; `/teams` route chunk 12.90 kB and shared data chunk 1,981.71 kB plus lazy learnsets chunk 3,199.53 kB.
- `pnpm build` (final tree after changes and formatting) — exit 0; `/teams` route chunk 12.89 kB, shared chunk 538.61 kB, no learnsets chunk.
- Marker search over `src/` (including `dex-gen9.json`), `dist/client`, and `dist/server` — exit 0; marker found in the normalized `@pkmn/dex` learnsets source and absent from all three locations.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/teams/PartySlotCard.test.tsx src/lib/teams/showdown.test.ts src/lib/teams/champions-species.test.ts` — exit 0; 25 tests passed, 0 failed.
- `pnpm lint` — exit 0; oxlint clean, react-doctor "No issues found".
- `pnpm exec oxfmt scripts/generate-dex-client-data.ts src/lib/teams/data/dex-gen9.json src/lib/teams/dex-reference.ts src/lib/teams/identifiers.ts src/components/teams/party-slot-helpers.ts src/components/teams/TeamCard.tsx src/lib/teams/champions-species.ts src/lib/teams/showdown.ts docs/tickets/accepted/05-pkmn-dex-client-bundle.md docs/plans/VG-005-pkmn-dex-client-bundle.md` — exit 0.
- Manual step 11 walk-through — skipped; reason recorded above.
