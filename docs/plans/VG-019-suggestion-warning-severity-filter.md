---
ticket: VG-019
title: "Filter suggestion warnings to the severities the option introduced"
---

## Goal

A suggestion option's `warnings` no longer present a pre-existing error-severity slot
issue as if it were a new warning. Rejection logic, effects, changes, the version-2
schema, and the warning bounds (dedupe, 400-character slice, 16-entry cap) keep their
shapes, and the advisor contract doc states the warning semantics in the same commit.

## Current behavior

- **Warnings come from the whole slot:** `suggest` builds each option's `warnings` by
  mapping over `slotInspection?.issues` — every issue on the resulting slot, whatever
  its severity — deduplicated by message only (the first 400 characters), capped at 16
  entries (`src/lib/teams/advisor-tools/suggest.ts:142-145`).
- **Baseline errors survive on purpose:** the tool rejects an option only for newly
  introduced error-severity issues; it compares the after-state against the
  before-state's error keys (`suggest.ts:98-102`, `suggest.ts:119-141`). A pre-existing
  error the option did not cause therefore passes rejection and then lands in the
  option's `warnings`.
- **Severity vocabulary:** issues carry `severity` of
  `error | unknown | incomplete | warning`
  (`src/lib/teams/advisor-tools/roster-inspection.ts:24`).
- **The mislabel in the UI:** the browser prefixes every warning with a literal
  "Warning: " when rendering the option
  (`src/components/chat/SuggestionButtons.tsx:128-136`). A pre-existing error such as
  "Move X is not in Y's reference learnset." thus shows as "Warning: …" on a button
  that would, in fact, keep that condition.
- **Contract context:** the errors/warnings distinction is maintained elsewhere in the
  contract — `check_team_legality` reports separate `errors` and `warnings` summary
  counts (`src/lib/teams/advisor-tools/advisor-tool-definitions.ts:163-168`), and the
  `suggest` tool description promises `warnings`
  (`docs/ai-advisor-tools.md:26`); option `warnings` is a plain string array
  (`docs/ai-advisor-tools.md:30`).

## Implementation steps

All changes run in the ticket's worktree. No database involvement.

1. **Filter the warning construction in `src/lib/teams/advisor-tools/suggest.ts`.**
   At `suggest.ts:142-145`, map only the issues whose severity is not `error`:
   keep `warning`, `incomplete`, and `unknown`; drop `error`. The dedupe (first
   400 characters of the message), the 16-entry cap, and the `warnings: string[]`
   shape all survive unchanged.
   **Decision — the filter route, not the label route.** The spec offers both. The
   code settles it: the UI hard-prefixes every warning string with a literal
   "Warning: " (`SuggestionButtons.tsx:132`), so a distinct "Already present: …"
   label would render as "Warning: Already present: …" — still presenting the
   pre-existing error as a warning, failing the end state unless the UI prefix also
   became conditional (a second change surface for the same one-line problem). The
   filter route needs exactly one change in one file, keeps `warnings` a plain string
   array the model already parses (`docs/ai-advisor-tools.md:30`), and leaves the
   "Warning: " prefix truthful for everything that reaches it — no UI change needed.
   A provenance-based filter ("only issues the option introduced") was also
   considered and rejected: rejection already removes option-introduced errors and
   unverifiable checks (`suggest.ts:119-141`), so a provenance filter would leave
   `warnings` nearly always empty and strip a promised output
   (`docs/ai-advisor-tools.md:26`) of meaning.
   **Decision — unknown-severity issues stay visible.** The spec flags this case as
   uncovered by the ticket. Unknown issues are unresolved references, not errors;
   the contract separates errors from unknowns/incompletes/warnings
   (`advisor-tool-definitions.ts:163-168`), so they are not part of the mislabel this
   ticket fixes. Silencing them would hide that the resulting slot still carries
   unverifiable checks — a behavior loss the ticket never asked for. Dropping only
   `error` is the smallest change that satisfies the acceptance criterion.

2. **Update the advisor contract doc in the same commit.** In
   `docs/ai-advisor-tools.md`, add one clause to the `suggest` row (line 26) or the
   suggestion-history section (line 30): option warnings carry the resulting slot's
   non-error advisories (`warning`, `unknown`, `incomplete`) and never re-present a
   pre-existing error-severity issue as a new warning. Why: a tool behavior change
   requires the contract doc updated in the same commit
   (`vgclaw-advisor-changes` skill).

3. **Add the unit test.** In `src/lib/teams/advisor-tools/suggest-options.test.ts`
   (the suite that already asserts ready-option shape), build a slot that already
   carries an error-severity issue (for example a move outside the reference
   learnset) plus a fix option that changes a different field and introduces no new
   errors, run `suggestTeamChange`, and assert the returned option's `warnings`
   exclude the pre-existing error's message. Reuse the existing scenario helpers
   (`makeSlot`/`makeRoster`/`doublesContext`, `suggest-options.test.ts:19-34` and
   `suggest-helpers.ts`). If the fixture needs an error-severity issue the existing
   helpers do not produce, prefer a real learnset violation over mocking, so the test
   proves the actual severity classification end to end.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/suggest.test.ts src/lib/teams/advisor-tools/suggest-options.test.ts` — the `--tsconfig` flag is mandatory; without it JSX suites fail with "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm test` — the spec requires the full suite before claiming done; the
  `SuggestionButtons` suite and the legality suites share fixtures with the touched
  path and must stay green.

## Rollback and risks

- **Revert path:** `git revert` the commit touching `suggest.ts`, the test file, and
  `docs/ai-advisor-tools.md`. One filter expression and one test case; no schema, no
  migration, no UI file.
- **Information loss:** options that keep a pre-existing error no longer surface it
  in `warnings`, so the model loses that one prompt-level signal. The trainer still
  sees the error through `check_team_legality`'s separate error counts
  (`advisor-tool-definitions.ts:163-168`) and any rejection messages; the option's
  `changes` still describe exactly what it does.
- **Follow-up ticket worth filing:** "surface pre-existing slot errors through advisor
  prose instead of option warnings" — if the advisor's replies should mention the
  pre-existing condition when presenting such an option, that belongs in the advisor
  prompt contract, not in this warning filter. Do not fold it in here.

## Completion log

**Executed:** 2026-12-21 in worktree `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-019-suggestion-warning-severity-filter` on branch `VG-019-suggestion-warning-severity-filter`.

**What changed:**

- `src/lib/teams/advisor-tools/suggest.ts`: option warnings now skip issues whose severity is `error`. The dedupe, the 400-character slice, and the 16-entry cap stay the same. Warnings still show `warning`, `incomplete`, and `unknown` issues.
- `docs/ai-advisor-tools.md`: the shared suggestion contract now states that option warnings carry only non-error advisories and never re-present a pre-existing error as a new warning.
- `src/lib/teams/advisor-tools/suggest-options.test.ts`: added a test where slot 1 (Venusaur) starts with a real learnset error ("Fake Out" is not in its reference learnset) and slot 2 (Whimsicott) shares its Leftovers item, which triggers a warning. Changing Venusaur's nature returns a ready option whose warnings leave out the learnset error and keep the duplicate-item warning.
- `docs/tickets/accepted/19-suggestion-warning-severity-filter.md`: status set to `completed`.

**Deviations:** None from the plan's steps. The new test also adds a second slot with a duplicate held item so it proves a non-error warning still shows; the plan only required proving the error is left out.

**Merge note:** This branch starts from main and does not include the sibling lanes' changes (VG-013 and VG-018 edited `docs/ai-advisor-tools.md`). The doc clause added here is in the shared suggestion contract bullet; expect a small merge conflict or adjacent edit there.

**Verification:**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/suggest.test.ts src/lib/teams/advisor-tools/suggest-options.test.ts` — exit 0 (13 tests passed).
- `pnpm lint` — exit 0.
- `pnpm test` — exit 0 (243 tests passed).
- `pnpm exec oxfmt --check src/lib/teams/advisor-tools/suggest.ts src/lib/teams/advisor-tools/suggest-options.test.ts` — exit 0 (changed source files already formatted).

**Skipped:** The spec's manual runtime browser check was not run because the plan's Verification section does not include it and this lane had no running dev server.
