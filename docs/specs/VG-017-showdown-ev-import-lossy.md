---
kind: spec
ticket: VG-017
verified: 2026-12-21
---

# Stop silently flooring non-canonical EVs on Showdown import

**Purpose:** decide and implement how import handles EV values the editor cannot store exactly, so a pasted standard spread no longer round-trips into different numbers without warning. **Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Import converts EVs by flooring.** `importStatPoints` validates each raw EV as an integer from 0 to 252 (`src/lib/teams/showdown.ts:316-319`), then converts it with `evToPoints` at `src/lib/teams/showdown.ts:321`. `evToPoints` is `Math.floor((ev + 4) / 8)` (`src/lib/teams/showdown.ts:398-400`), so any value not of the form `8n-4` rounds down: 248 becomes 31 stat points.
- **Export converts back, and the numbers drift.** `exportSlot` maps stat points back with `pointsToEv` (`src/lib/teams/showdown.ts:171-178`), which is `points === 0 ? 0 : 8 * points - 4` (`src/lib/teams/showdown.ts:394-396`). A 248 EV imports as 31 points and exports as 244. Import followed by export is not a round trip, and nothing tells the user.
- **The docs warn about other metadata, not this.** The `importRoster` docstring lists the metadata Roster cannot store (Tera Type, IVs, Level, and more) and lists every thrown error, including "EV values over 252" (`src/lib/teams/showdown.ts:46-55`). It does not mention flooring of non-canonical values.
- **The import modal hint is partial.** It says "EVs are converted to editor stat points" (`src/components/teams/TeamEditorImportModal.tsx:26-29`) but does not say that non-canonical values are rounded down.
- **Tests cover canonical values only.** `src/lib/teams/showdown.test.ts` asserts canonical EV round trips (lines 17, 230) and rejection of EVs over 252 (lines 371-372). No test imports a non-canonical value such as 248.
- **Citation drift:** the ticket cites `src/lib/teams/showdown.ts:405-421` for the two conversion functions. They now sit at lines 394-400. The formulas are unchanged.

## Required end state

The ticket's Resolution offers two acceptable behaviors; the developer picks one at spec review. Exactly one of these holds (mirrors the ticket's Resolution):

- **Reject:** import rejects non-canonical EVs like other unrepresentable metadata, with a clear per-set error message. The accepted values are exactly 0 and `8n-4` for `n` from 1 to 32, because `pointsToEv` (`src/lib/teams/showdown.ts:394-396`) maps every other point value back to a different EV.
- **Document:** flooring stays, and the import modal hint text states that EVs are converted to stat points and non-canonical values are rounded down (mirrors the ticket's Resolution wording).

In both cases:

- The import modal hint and the `importRoster` docstring agree with the chosen behavior (mirrors the ticket's Problem: the docstring warns about other unrepresented metadata but not this).
- A new test imports a set with a 248 EV and asserts the chosen behavior — rejection with its message, or documented flooring (mirrors the ticket's Verification).

## Constraints

- **One ticket, one problem.** Only the EV conversion path changes. The ignored-metadata list (Tera Type, IVs, Level, and the rest) stays as documented at `src/lib/teams/showdown.ts:46-55`.
- **Error copy follows the existing pattern.** Import errors are per-set messages like `Set N: ...` (`src/lib/teams/showdown.ts:317-319`, `src/lib/teams/showdown.ts:200`).
- **Keep the existing guards.** The 0-to-252 validation (`src/lib/teams/showdown.ts:316-319`) and the total stat-points cap at `maxStatPoints` (`src/lib/teams/showdown.ts:325-329`) stay.
- **Do not weaken export.** `pointsToEv` and the roster stat-point format are the editor's storage format (`src/lib/teams/showdown.ts:171-178`); this ticket does not change the stored representation.

## Verification

- **Focused suite:** extend `src/lib/teams/showdown.test.ts` with the 248-EV case, then run:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/showdown.test.ts
  ```

  The `--tsconfig` flag is mandatory (see the AGENTS.md verification notes).
- **Lint and format:** run `pnpm exec oxlint src/lib/teams/showdown.ts src/lib/teams/showdown.test.ts src/components/teams/TeamEditorImportModal.tsx` and `pnpm exec oxfmt` on the changed files.
- **Manual check:** in `pnpm dev`, paste a standard 248/176/116 spread into the import modal. Confirm the chosen behavior end to end: an import error, or a successful import whose re-export shows the documented rounded values.
