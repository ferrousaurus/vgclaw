---
ticket: VG-036
title: "Defer the advisor dataset build out of module scope"
---

## Goal

Importing any advisor module performs no dataset build. The dataset builds once,
lazily, on the first tool access, and every tool returns exactly the results it
returns today (spec Required end state, items 1-3).

## Current behavior

**The dataset builds at import time.** `data.ts` registers the `@pkmn/dex`
Champions mod at module scope (`src/lib/teams/advisor-tools/data.ts:90`) and
runs the derived-map build at module scope: the species scan with per-species
learnset extraction (`data.ts:202-211`, via `learnsetMoveNames` at
`data.ts:174-187`), the Mega-form map (`data.ts:216-240`), `pokemonByKey`
(`data.ts:242-259`, calling `learnsetMoveNames` again per species at
`data.ts:253`), `movesByKey` (`data.ts:306-324`), `abilitiesByKey`
(`data.ts:326-332`), `itemsByKey` (`data.ts:387-393`), and the type chart
(`data.ts:433`).

**The build runs at process start for every SSR path.** The route module
imports the advisor tools (`src/routes/api/chat.ts:19-20`), and the generated
route tree imports the route module (`src/routeTree.gen.ts:13`), so the
module-scope build executes at process start — for every SSR request path, not
just chat.

**Every dataset consumer is synchronous.** The built maps are read synchronously
inside handler code: `getTypeMultiplier` indexes `typeChart`
(`src/lib/teams/advisor-tools/type-matchups.ts:32-37`) and `abilitiesByKey`
(`type-matchups.ts:175`); `candidates-scoring.ts` reads `movesByKey`
(`candidates-scoring.ts:33,47`); `candidates.ts` iterates `pokemonByKey`
(`candidates.ts:148,155,300,304`); `roles.ts` reads both maps
(`roles.ts:86-89,100,121,235,286,355,365`); `lookup-search-collectors.ts`
iterates all four maps (`lookup-search-collectors.ts:37-145`); and
`role-request-sets.ts` reads `abilitiesByKey` (`role-request-sets.ts:41`).
`normalization.ts` also builds indexes from the maps at module scope —
`moveIndex`, `abilityIndex`, `itemIndex` (`normalization.ts:86-88`) and
`speciesIndex` (`normalization.ts:126-159`) — and `resolveSpecies` is a
synchronous function over that index (`normalization.ts:161`).

**Tests import the maps synchronously too.** `package-data.test.ts:4-12`,
`package-data-backup.test.ts:7`, `repairs-reference.test.ts:7,150,170`,
`legality-analysis.test.ts:3,19,238,282`, and `test-helpers.ts:2,159,178`.

**The provenance contract.** The reference data "is built from the registered
`@pkmn/dex` Champions mod ... rather than static JSON files"
(`docs/ai-advisor-tools.md:42`), and species resolution is synchronous and
package-only (`docs/ai-advisor-tools.md:19,42`). The advisor-changes skill
records this ticket and says to prefer lazy init
(`.agents/skills/vgclaw-advisor-changes/SKILL.md:23`).

**Spec citation drift (already resolved in the spec).** The ticket cited
`data.ts:187-236` and `api/chat.ts:6`; the build now spans `data.ts:202-259`
and `data.ts:306-433`, and the advisor-tools import sits at
`src/routes/api/chat.ts:19`. The claims hold at the current lines.

## Implementation steps

No step touches `src/lib/db/schema.ts`; no migration is needed.

**Decision committed (developer may veto at plan review):** the export shape is
one exported memoized `dataset` object in `data.ts` whose properties are lazy
getters — `dataset.pokemonByKey`, `dataset.movesByKey`,
`dataset.abilitiesByKey`, `dataset.itemsByKey`, `dataset.typeChart`. The first
property access triggers one build; every later access returns the cached maps.
Grounding: reads stay synchronous property accesses, so every consumer converts
with a mechanical prefix change — no async refactor, and the documented
contract that species lookups stay synchronous survives
(`docs/ai-advisor-tools.md:19,42`). Rejected alternatives: an `export let`
populated on first use (a consumer could read `undefined` before init), and
getter functions such as `getMovesByKey()` (same churn as the prefix change but
renames the concept at every call site). This settles the open decision the
spec left to planning (spec, "Decision needed").

1. **Make the dataset lazy in `data.ts`.** File:
   `src/lib/teams/advisor-tools/data.ts`. Move the module-scope build
   (`data.ts:202-259`, `data.ts:306-433`) into a memoized builder. Export the
   `dataset` object with the five lazy getter properties. Keep the static
   exports unchanged — `statKeys` (`data.ts:67`), `typeNames`
   (`data.ts:68-87`), the type exports (`data.ts:13-88`), the data-metadata
   re-exports (`data.ts:435-445`), and `referenceDex` (`data.ts:447`). Why:
   this removes the import-time build, the ticket's core problem.
2. **Make the `normalization.ts` indexes lazy.** File:
   `src/lib/teams/advisor-tools/normalization.ts`. Turn the module-scope
   `moveIndex`, `abilityIndex`, `itemIndex` (`normalization.ts:86-88`) and
   `speciesIndex` (`normalization.ts:126-159`) into memoized lazy accessors
   built over `dataset.*`. `resolveSpecies` (`normalization.ts:161`) stays
   synchronous and package-only, and its reads at `normalization.ts:200,261-271`
   go through the lazy accessors. Why: the spec requires this in the same
   change — otherwise the boot cost moves to the normalization import (spec
   Required end state, item 1).
3. **Update the map consumers mechanically.** Files:
   `src/lib/teams/advisor-tools/candidates.ts`,
   `candidates-scoring.ts`, `role-request-sets.ts`, `type-matchups.ts`,
   `roles.ts`, `lookup-search-collectors.ts`, and the test files
   `package-data.test.ts`, `package-data-backup.test.ts`,
   `repairs-reference.test.ts`, `legality-analysis.test.ts`, plus
   `test-helpers.ts`. Change each import of a built map to `dataset` and prefix
   each read with `dataset.` — for example `movesByKey[moveName]` becomes
   `dataset.movesByKey[moveName]`. Why: mechanical import change, no async
   refactor. Files that import only static exports (`typeNames`, `statKeys`)
   or metadata re-exports (`createResultMeta`, `checkRegulation`, `provenance`,
   `snapshotRegulations`) stay unchanged.
4. **Change nothing else.** No prompt change, no tool schema or result change,
   no `docs/ai-advisor-tools.md` change: the tools return the same data, and
   the provenance contract (`docs/ai-advisor-tools.md:42`) still holds at
   runtime. Why: VG-036 moves when the dataset builds, not what the tools
   return (spec Constraints, "Timing only").

## Verification

The exact commands that prove the plan is done, with nothing extra:

- **Manual boot-time check, baseline then compare** (spec Verification). Before
  the change: run `pnpm dev`, then immediately after the server is ready run
  `time curl -s -o /dev/null http://localhost:5173/teams` and record the time.
  Apply the change, restart, and repeat. The first non-chat request must no
  longer include the dataset build. To observe the build directly, temporarily
  log the duration at the builder's entry point and confirm the log first
  appears on a chat request that calls a tool, not at process start.
- **Focused suites** — the `--tsconfig` flag is mandatory; without it JSX
  suites fail with "React is not defined". All four suites import the dataset
  maps directly and must pass unchanged after the build moves:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/package-data.test.ts src/lib/teams/advisor-tools/repairs-reference.test.ts src/lib/teams/advisor-tools/legality-analysis.test.ts src/lib/teams/advisor-tools/package-data-backup.test.ts
  ```

- `pnpm lint` — source files changed.
- `pnpm build` — the change affects the import graph.

## Rollback and risks

- **A missed consumer breaks the build.** A file still importing a removed
  named export fails `pnpm build` (tsc) immediately. Revert the offending
  commit; the failure is loud, not silent.
- **A module-scope access was missed and the build still runs at import.** The
  boot-time check catches this: the baseline comparison shows the first
  non-chat request still slow, or the temporary log fires at process start.
  Grep for remaining direct uses of the old names and fix.
- **The first chat request gets slower.** The build moves to the first tool
  access; the cost is deferred, not removed. If the manual check shows the
  first tool call unacceptably slow, that is a measured trade-off to raise with
  the developer, not something to fix in this plan.
- **Getter overhead in hot loops.** `getTypeMultiplier`
  (`type-matchups.ts:32-37`) may run per damage pair; a property getter that
  returns cached state is negligible, but hoist the read out of the loop if
  profiling says otherwise.
- **Revert path.** The change is a self-contained commit over
  `data.ts`, `normalization.ts`, and the consumer updates; a single `git
  revert` restores import-time behavior.
- **Follow-up work worth new tickets (never folded into this plan).** If the
  first tool call pays a noticeable build, file a ticket for warming the
  dataset on the first chat-route import instead of the first tool call. Do not
  pre-build it here.
