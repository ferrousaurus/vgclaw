---
ticket: VG-018
title: "Fix baseSpeed/computedSpeed inconsistency in team analysis"
---

## Goal

For a resolved slot, the analysis tool reports `baseSpeed` and `computedSpeed`
from the same `baseStats.spe` source stat: the `types.length > 0` ternary on
`baseSpeed` is gone, and a focused test pins the relationship between the two
numbers. Mirrors the ticket's Resolution and Verification
(`docs/tickets/accepted/18-base-speed-computed-speed-consistency.md:22-25`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-018-base-speed-computed-speed-consistency.md`:

- `computeMemberSpeed` gates `baseSpeed` on types:
  `baseSpeed: types.length > 0 ? speciesResolved.entry.baseStats.spe : 0`
  (`src/lib/teams/advisor-tools/analysis-members.ts:180`).
- `computedSpeed` on the same speed object uses the same stat unconditionally:
  `Math.floor((speciesResolved.entry.baseStats.spe + 20 + slot.statPoints.spe) * natureModifier)`
  (`src/lib/teams/advisor-tools/analysis-members.ts:184-186`). Both branches of
  the ternary sit inside the `if (speciesResolved)` guard
  (`src/lib/teams/advisor-tools/analysis-members.ts:176`), so a resolved
  species entry always has a speed stat, and the output can show
  `computedSpeed: 85, baseSpeed: 0` for the same member.
- Both values reach the tool output: the member carries `speed` and
  `speedStatus` (`src/lib/teams/advisor-tools/analysis-members.ts:299-300`),
  and the `speedTiers` projection exposes `computedSpeed` and `baseSpeed` side
  by side (`src/lib/teams/advisor-tools/analysis.ts:180-191`).
- The Mega path already reports `baseSpeed` unconditionally from
  `selectedMega.baseStats.spe` (`src/lib/teams/advisor-tools/analysis-members.ts:220-232`,
  value at `:223`), which shows the ternary has no purpose.

## Implementation steps

1. **Remove the ternary** in
   `src/lib/teams/advisor-tools/analysis-members.ts:180`: report
   `baseSpeed: speciesResolved.entry.baseStats.spe` directly. Why: the guard at
   `:176` already ensures a resolved species entry, a resolved entry always has
   a speed stat, and the unconditional `computedSpeed` on the same object
   (`:184-186`) plus the Mega path (`:220-232`) prove the gate has no purpose.
2. **Touch nothing else.** The Mega path stays as is; the speed formula note
   stays as written (`src/lib/teams/advisor-tools/analysis-members.ts:187-188`,
   `src/lib/teams/advisor-tools/analysis.ts:159`); unresolved natures still
   yield `speedStatus: "unknown_nature"` with no speed object instead of
   assuming neutral (`src/lib/teams/advisor-tools/analysis-members.ts:174-192`,
   matching `docs/ai-advisor-tools.md:44-45`); no battle simulation is added
   (`docs/ai-advisor-tools.md:44`). Why: the ticket's constraint — only the
   base-form ternary changes.
3. **Extend the analysis test** in
   `src/lib/teams/advisor-tools/legality-analysis.test.ts`: the doubles
   assertion at `:271-275` already reads `speed.computedSpeed` for a resolved
   slot; widen that member type to also read `speed.baseSpeed` and
   `speed.spePoints`, and assert both sides derive from the same stat —
   `baseSpeed` equals the fixture species' base Speed stat, and
   `computedSpeed` equals `Math.floor((baseSpeed + 20 + spePoints) *
   natureModifier)`. This is the ticket's
   `baseSpeed === computedSpeed - modifiers` shape, made exact by the formula
   at `src/lib/teams/advisor-tools/analysis-members.ts:184-186`. Why: the
   ticket's Verification, and it fails if either value stops tracking
   `baseStats.spe`.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/legality-analysis.test.ts src/lib/teams/advisor-tools/reliability.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm exec oxlint src/lib/teams/advisor-tools/analysis-members.ts src/lib/teams/advisor-tools/legality-analysis.test.ts`
- `pnpm exec oxfmt` on the changed files.
- Manual check in `pnpm dev`: ask the advisor to analyze a fully resolved team;
  the `analyze_team_structure` output's `speedTiers` rows show a `baseSpeed`
  consistent with each `computedSpeed` (`src/lib/teams/advisor-tools/analysis.ts:180-191`).

## Rollback and risks

- **Revert** is restoring the ternary at
  `src/lib/teams/advisor-tools/analysis-members.ts:180` and deleting the new
  test assertions. One file of logic, one test file.
- **Risk: an output consumer relied on `baseSpeed: 0` for typeless resolved
  species.** None known: `speedTiers` (`src/lib/teams/advisor-tools/analysis.ts:180-191`)
  exposes both values side by side, and the Mega path never used the gate. If a
  consumer turns out to depend on the old shape, file a new ticket rather than
  re-gating the value here.
- **Follow-up:** none known; anything discovered becomes a new ticket.

## Completion log

Date: 2026-12-21. Branch: `VG-018-base-speed-computed-speed-consistency`. Worktree: `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-018-base-speed-computed-speed-consistency`.

### What changed

- `src/lib/teams/advisor-tools/analysis-members.ts`: `computeMemberSpeed` now reports `baseSpeed` as `speciesResolved.entry.baseStats.spe` directly, with the `types.length > 0` ternary removed. The Mega path, the formula note, and the unknown-nature handling are unchanged.
- `src/lib/teams/advisor-tools/legality-analysis.test.ts`: the existing doubles assertion for slot 0 now also reads `speed.baseSpeed` and `speed.spePoints` and checks that `baseSpeed` equals `pokemonByKey.Venusaur.baseStats.spe` and that `computedSpeed` equals `Math.floor((baseSpeed + 20 + spePoints) * 1)` for the fixture's neutral Hardy nature.
- `docs/tickets/accepted/18-base-speed-computed-speed-consistency.md`: set from `defined` to `in-progress`, then to `completed`.

### Deviations

- I also removed the `types` parameter from `computeMemberSpeed` and its argument at the call site. The ternary was the only use of that parameter, and `tsconfig.app.json` has `noUnusedParameters: true`. This is a signature cleanup with no behavior change.
- The plan cites `docs/ai-advisor-tools.md:44-45` for the unknown-nature rule. On this branch those lines cover heuristic analysis and native SP rules, not nature handling. This is expected sibling-lane overlap (`VG-013` edits that document; the worktree branches from main). The code constraint in step 2 was honored as written, and the merge reviewer should check the doc reference after the sibling lane lands.
- The manual `pnpm dev` check was not run: it needs a live dev stack and an interactive advisor chat. All automated checks passed.

### Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/legality-analysis.test.ts src/lib/teams/advisor-tools/reliability.test.ts` — exit 0; 10 tests passed, 0 failed.
- `pnpm exec oxlint src/lib/teams/advisor-tools/analysis-members.ts src/lib/teams/advisor-tools/legality-analysis.test.ts` — exit 0.
- `pnpm exec oxfmt src/lib/teams/advisor-tools/analysis-members.ts src/lib/teams/advisor-tools/legality-analysis.test.ts docs/plans/VG-018-base-speed-computed-speed-consistency.md docs/specs/VG-018-base-speed-computed-speed-consistency.md docs/tickets/accepted/18-base-speed-computed-speed-consistency.md` — exit 0.
- Pending manual check: in `pnpm dev`, analyze a fully resolved team and confirm `speedTiers` rows show `baseSpeed` consistent with each `computedSpeed`.
