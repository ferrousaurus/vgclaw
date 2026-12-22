---
kind: spec
ticket: VG-018
verified: 2026-12-21
---

# Fix baseSpeed/computedSpeed inconsistency in team analysis

**Purpose:** make the analysis tool report base Speed and computed Speed from the same source stat for a resolved slot, so the two numbers can no longer disagree in tool output. **Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **The ternary gates `baseSpeed` on types.** `computeMemberSpeed` sets `baseSpeed: types.length > 0 ? speciesResolved.entry.baseStats.spe : 0` (`src/lib/teams/advisor-tools/analysis-members.ts:180`).
- **`computedSpeed` uses the same stat unconditionally.** Three lines below, it is `Math.floor((speciesResolved.entry.baseStats.spe + 20 + slot.statPoints.spe) * natureModifier)` (`src/lib/teams/advisor-tools/analysis-members.ts:184-186`). Both branches of the ternary sit inside the `if (speciesResolved)` guard (`src/lib/teams/advisor-tools/analysis-members.ts:176`), so a resolved species entry always has a speed stat. The output can therefore show `computedSpeed: 85, baseSpeed: 0` for the same member.
- **Both values reach the tool output.** The member carries `speed` and `speedStatus` (`src/lib/teams/advisor-tools/analysis-members.ts:299-300`), and the `speedTiers` projection in the analysis result exposes `computedSpeed` and `baseSpeed` side by side (`src/lib/teams/advisor-tools/analysis.ts:180-191`).
- **The Mega path already reports `baseSpeed` unconditionally** from `selectedMega.baseStats.spe` (`src/lib/teams/advisor-tools/analysis-members.ts:223`), which shows the ternary has no purpose.
- **Citation drift:** the ticket cites `src/lib/teams/advisor-tools/analysis.ts:179`. The member-building code moved into `analysis-members.ts`; the ternary is now at `src/lib/teams/advisor-tools/analysis-members.ts:180`. The behavior is unchanged.

## Required end state

- **Remove the ternary.** `computeMemberSpeed` reports `speciesResolved.entry.baseStats.spe` directly (mirrors the ticket's Resolution).
- **One source stat.** For a resolved slot with a resolved nature, `baseSpeed` and `computedSpeed` derive from the same `baseStats.spe` value (mirrors the ticket's Problem).
- **Test the relationship.** The analysis test asserts `baseSpeed === computedSpeed - modifiers` for a resolved slot (mirrors the ticket's Verification).

## Constraints

- **Respect the advisor tool contract.** Analysis stays heuristic over confirmed roster data only, with no battle simulation (`docs/ai-advisor-tools.md:44`), and the speed formula note stays as written (`src/lib/teams/advisor-tools/analysis-members.ts:187-188`, `src/lib/teams/advisor-tools/analysis.ts:159`).
- **Touch only the base-form ternary.** The Mega path (`src/lib/teams/advisor-tools/analysis-members.ts:220-232`) already reports `baseSpeed` unconditionally and stays as is.
- **Keep the unknown-nature handling.** Unresolved natures still yield `speedStatus: "unknown_nature"` and no speed object instead of assuming neutral (`src/lib/teams/advisor-tools/analysis-members.ts:174-192`), matching `docs/ai-advisor-tools.md:45`.

## Verification

- **Focused suites:** extend `src/lib/teams/advisor-tools/legality-analysis.test.ts` (it already calls `analyzeTeamStructure` and asserts `computedSpeed`, line 275) with the `baseSpeed === computedSpeed - modifiers` assertion for a resolved slot, then run:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/legality-analysis.test.ts src/lib/teams/advisor-tools/reliability.test.ts
  ```

  The `--tsconfig` flag is mandatory (see the AGENTS.md verification notes).

- **Lint and format:** run `pnpm exec oxlint src/lib/teams/advisor-tools/analysis-members.ts src/lib/teams/advisor-tools/legality-analysis.test.ts` and `pnpm exec oxfmt` on the changed files.
- **Manual check:** in `pnpm dev`, ask the advisor to analyze a fully resolved team. The `analyze_team_structure` output's `speedTiers` rows show a `baseSpeed` consistent with each `computedSpeed` (`src/lib/teams/advisor-tools/analysis.ts:180-191`).
