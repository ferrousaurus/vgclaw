---
ticket: VG-017
title: "Stop silently flooring non-canonical EVs on Showdown import"
---

## Goal

Showdown import stays lossy-by-flooring for non-canonical EVs, and the user is
told: the import modal hint and the `importRoster` docstring both state that EVs
are converted to editor stat points and that non-canonical values are rounded
down, and a focused test pins the 248 → 31 stat points → 244 behavior. The
spec's reject option was declined; the decision and why are recorded in step 1.

## Current behavior

As spec'd and verified 2026-12-21 in `docs/specs/VG-017-showdown-ev-import-lossy.md`:

- Import validates each raw EV as an integer from 0 to 252
  (`src/lib/teams/showdown.ts:316-319`), then converts it with `evToPoints`
  (`src/lib/teams/showdown.ts:321`), which is `Math.floor((ev + 4) / 8)`
  (`src/lib/teams/showdown.ts:398-400`). Any value not of the form `8n-4`
  rounds down: 248 becomes 31 stat points.
- Export converts back with `pointsToEv`, which is
  `points === 0 ? 0 : 8 * points - 4` (`src/lib/teams/showdown.ts:394-396`,
  used at `src/lib/teams/showdown.ts:171-178`), so 31 points export as 244.
  Import followed by export is not a round trip, and nothing tells the user.
- The `importRoster` docstring lists the metadata Roster cannot store
  (Tera Type, IVs, Level, and more) and every thrown error, including EV values
  over 252 (`src/lib/teams/showdown.ts:46-55`), but not the flooring.
- The import modal hint says "EVs are converted to editor stat points"
  (`src/components/teams/TeamEditorImportModal.tsx:26-29`) without the rounding
  note.
- Tests cover canonical values only: a canonical round trip
  (`src/lib/teams/showdown.test.ts:17`, `src/lib/teams/showdown.test.ts:230`)
  and rejection of EVs over 252 (`src/lib/teams/showdown.test.ts:370-373`). No
  test imports a non-canonical value such as 248.

## Implementation steps

1. **Settle the open decision: Document, not Reject.** The spec left
   reject-vs-document open; this plan chooses Document. Why the evidence
   supports it: the ticket's own problem statement says users paste
   248/176/116 spreads constantly (`docs/tickets/accepted/17-showdown-ev-import-lossy.md:19`),
   and two of those three values are non-canonical — 248 and 176 are not of the
   form `8n-4`, only 116 is — so rejecting would fail the most common import
   flow the ticket describes. Flooring is also the only representable mapping:
   the editor stores native stat points (0-32 per stat, 66 total,
   `src/lib/teams/roster.ts:28`), so a 248 EV has no exact storage, and
   flooring it to 31 points is the nearest-representable conversion rather than
   corruption. The harm the ticket names is drift "without warning"
   (`docs/tickets/accepted/17-showdown-ev-import-lossy.md:19`); the warning fixes exactly
   that while keeping imports working. Reject would change the accepted input
   surface for every real spread; Document changes copy and tests only.
2. **Update the import modal hint** in
   `src/components/teams/TeamEditorImportModal.tsx:26-29`: keep "EVs are
   converted to editor stat points" and add that non-canonical values are
   rounded down to the nearest supported stat point (for example, 248 becomes
   31). Why: this is the user-facing warning the ticket asks for, and it must
   agree with the docstring.
3. **Update the `importRoster` docstring** in `src/lib/teams/showdown.ts:46-55`:
   add that EVs are converted with `Math.floor((ev + 4) / 8)`, so values not of
   the form `8n-4` round down and export shows the rounded value. Why: the
   docstring already warns about every other unrepresented behavior; this
   closes the gap so hint and docstring state the same behavior.
4. **Keep all guards and formulas unchanged**: the 0-252 validation
   (`src/lib/teams/showdown.ts:316-319`), the total stat-points cap
   (`src/lib/teams/showdown.ts:325-329`), the `pointsToEv`/`evToPoints`
   formulas (`src/lib/teams/showdown.ts:394-400`), the stored stat-point
   format, and the ignored-metadata list (Tera Type, IVs, Level, and the rest).
   Why: one ticket, one problem — only the EV path's documentation and tests
   change.
5. **Add the 248-EV test** to `src/lib/teams/showdown.test.ts`, following the
   existing import assert shape (`src/lib/teams/showdown.test.ts:11-31`): import
   a set with `EVs: 248 HP`, assert `importRoster` succeeds with `hp: 31` stat
   points (the documented flooring), and run the imported roster through
   `exportRoster` to assert the re-exported set shows `244` HP. Why: the
   ticket's Verification asks for a 248-EV case asserting the chosen behavior,
   and the export half pins the drift the hint warns about.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/showdown.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm exec oxlint src/lib/teams/showdown.ts src/lib/teams/showdown.test.ts src/components/teams/TeamEditorImportModal.tsx`
- `pnpm exec oxfmt` on the changed files.
- Manual check in `pnpm dev`: paste a 248/176/116 spread into the import modal.
  Import succeeds, the hint states the rounding, and re-export shows the
  rounded values (248 → 244, 176 → 172, 116 unchanged).

## Rollback and risks

- **Revert** is restoring the hint text and the docstring, and deleting the new
  test case. No logic changes, no schema change, no stored-format change.
- **Risk: users still expect exact round-trips.** The warning sets the
  expectation, but a user comparing import-then-export byte-for-byte sees
  different EVs. If that proves unacceptable, file a follow-up ticket for the
  Reject option (accept exactly 0 and `8n-4`, with a per-set error following
  the `Set N: ...` pattern) — never fold it into this plan.
- **Risk: hint and docstring drift apart** again after future edits. Both texts
  are named in steps 2 and 3, so review both together.

## Completion log

Date: 2026-12-21. Executed in the `VG-017-showdown-ev-import-lossy` worktree
(branched from `main`).

### What changed

- `src/components/teams/TeamEditorImportModal.tsx`: the import hint now says
  non-canonical EVs are rounded down to the nearest supported stat point (for
  example, 248 becomes 31), alongside the existing note that EVs are converted
  to editor stat points and unsupported details are not retained.
- `src/lib/teams/showdown.ts`: the `importRoster` docstring now states that EVs
  are converted with `Math.floor((ev + 4) / 8)`, so values not of the form
  `8n - 4` round down and export shows the rounded value (248 becomes 31 stat
  points and exports as 244). No logic, guards, formulas, or ignored-metadata
  list changed.
- `src/lib/teams/showdown.test.ts`: new test "floors non-canonical EVs on
  import and exports the rounded value" imports `Pikachu` with `EVs: 248 HP`,
  asserts `hp: 31`, and asserts `exportRoster` shows `EVs: 244 HP`.
- `docs/tickets/accepted/17-showdown-ev-import-lossy.md`: status moved from `defined`
  to `in-progress`, then to `completed`.
- `docs/plans/VG-017-showdown-ev-import-lossy.md` and
  `docs/specs/VG-017-showdown-ev-import-lossy.md`: copied from the main
  checkout (they were untracked there) and committed with this work.

### Deviations

None in behavior or scope. The plan's current-behavior citations all matched
the worktree code, so the plan ran as written. Note for the merge reviewer:
this lane branched from `main`; VG-005's `showdown.ts` import rewiring is not
present here, so expect sibling overlap in that file on merge.

### Verification evidence

All commands ran in the worktree directory.

| Command                                                                                                                    | Exit status                   |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `pnpm install`                                                                                                             | 0                             |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/showdown.test.ts`                                         | 0 (13 tests passed, 0 failed) |
| `pnpm exec oxlint src/lib/teams/showdown.ts src/lib/teams/showdown.test.ts src/components/teams/TeamEditorImportModal.tsx` | 0                             |
| `pnpm exec oxfmt src/lib/teams/showdown.ts src/lib/teams/showdown.test.ts src/components/teams/TeamEditorImportModal.tsx`  | 0                             |

### Pending manual check

The `pnpm dev` walk-through (paste a 248/176/116 spread into the import modal;
confirm the hint shows the rounding and re-export shows 248 → 244, 176 → 172,
116 unchanged) was not run by this lane. It is pending the developer's accept
review and needs the Aspire stack or `pnpm vite:dev` (see `AGENTS.md`).
