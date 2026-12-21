---
ticket: VG-053
title: "Run react-doctor in the lint script"
---

## Goal

`pnpm lint` runs oxlint then react-doctor and exits 0, with react-doctor
pinned as a devDependency, a committed `doctor.config.json`, and a fresh
full scan reporting zero findings — every finding from the 2026-12-21
scan fixed or suppressed inline with a justification.

## Current behavior

`package.json:15-15` runs `"lint": "oxlint"` only; react-doctor 0.9.23 is
neither a devDependency (`package.json:53-85`) nor configured (no
`doctor.config.json`). The fresh scan on the merged post-VG-052 code
reports 64 issues (1 error, 63 warnings) — the error is the React
Compiler blockage at `src/components/teams/use-team-save.ts:117-117`,
inside the autosave `while`-loop guard. The spec at
`docs/specs/VG-053-react-doctor-lint-integration.md` carries the full
findings table, verified 2026-12-21.

## Implementation steps

Every step runs in the ticket's worktree. After each numbered step, the
per-step check passes before the next step starts. Disjoint steps may
run as parallel lanes, but commits keep this order; steps 5 and 6 run
after step 2 because they touch files step 2 also touches
(`preview.ts`, `SuggestionButtons.tsx`).

1. **Install and configure.** Run `pnpm add -D react-doctor` (pins
   0.9.23). Commit `doctor.config.json`:

   ```jsonc
   {
     "$schema": "https://react.doctor/schema/config.json",
     "ignore": { "files": ["src/clients/pokeapi/**", "src/routeTree.gen.ts"] },
     "noScore": true,
     "supplyChain": { "enabled": false },
     "blocking": "warning"
   }
   ```

   Change `package.json:15-15` to `"lint": "oxlint && react-doctor -y"`.
   Check: `pnpm lint` runs oxlint (exit 0) then react-doctor, which
   reports 63 findings — the 64 minus the generated-file finding the
   ignore clears — and exits non-zero.

2. **Zod migration (23 sites).** Apply each diagnostic's zod-4
   replacement with identical validation outcomes, in
   `src/lib/teams/advisor-suggest.ts:44-87`,
   `src/lib/teams/advisor-tools/advisor-tool-definitions.ts:96-347`,
   `src/lib/teams/advisor-tools/preview.ts:28`,
   `src/lib/teams/advisor-tools/roster-patch.ts:15-38`,
   `src/lib/teams/advisor-tools/suggest.ts:33-51`,
   `src/lib/teams/suggestion-values.ts:29-55`, and
   `src/components/chat/SuggestionButtons.tsx:18`. The schemas are the
   suggestion contract's validators — the advisor and SuggestionButtons
   suites prove no validation outcome changed. Check: the sites are
   zero in a fresh scan and those suites pass.

3. **Loop lookups (13 sites).** Build the Set or Map once before the
   loop, in `src/lib/teams/advisor-tools/candidates-scoring.ts:79-229`,
   `candidates.ts:297`, `lookup-search-collectors.ts:46-129`,
   `analysis-pairs.ts:167-251`, and the four component files
   `src/components/PokemonMoveSelect.tsx:68`,
   `src/components/PokemonSelect.tsx:27`,
   `src/components/teams/SlotMovesGrid.tsx:42`,
   `src/components/teams/SpeciesSpriteSelect.tsx:43`. No resolution
   ordering changes; rendered output byte-identical. Check: sites zero;
   the advisor suites pass.

4. **Test-file JSON clones (6 sites).** In
   `src/lib/chats/stream.test.ts:60-261`,
   `src/lib/teams/advisor-suggest-validation.test.ts:27-29`,
   `src/lib/teams/stored-roster.test.ts:23-66`: replace with
   `structuredClone` only where the test does not depend on JSON
   round-trip semantics; otherwise suppress inline naming that
   dependency (several of these sites already carry the equivalent
   oxlint suppression with that justification). Check: sites zero;
   those three suites pass.

5. **Async sequencing (9 sites).** In
   `src/lib/teams/advisor-tools/lookup-battle.ts:137`,
   `lookup-type-matchups.ts:167`,
   `roster-inspection.ts:131`,
   `roster-slot-inspection.ts:336` (await-in-loop);
   `preview.ts:239` (async-parallel);
   `preview.ts:244` and `roster-slot-inspection.ts:407`
   (sequential-independent); and `preview.ts:138-141` (loop lookups,
   same file). Rules: parallelize only over already-created promises —
   `Promise.all` preserves index ordering and does not change the
   bounded resolver's scheduling; where the loop creates each promise
   per iteration by design, suppress with justification naming the
   ordering or deadline semantics. The deadline and reliability suites
   must pass. Check: sites zero; the advisor suites pass.

6. **UI singles (9 sites).** Move the non-component exports out of
   `src/components/chat/SuggestionButtons.tsx:31-131` to a sibling
   module; hoist the Intl formatter at
   `src/components/chat/TeamChatsListView.tsx:15` to module scope;
   replace index-as-key at `src/components/chat/index.tsx:86` and
   `src/components/teams/TeamEditorPartyRail.tsx:84` with stable keys
   (or suppress with justification where the list is static); extract
   the high-complexity bodies at
   `src/components/utils/AdminModalChatCapsSection.tsx:24` and
   `src/components/utils/AppHeader.tsx:257` with byte-identical
   render; invalidate the account-status query on sign-in success at
   `src/components/utils/AuthModal.tsx:13` and the theme-preference
   query on save success at
   `src/components/utils/ThemeProvider.tsx:178`. Check: sites zero; the
   SuggestionButtons suite passes.

7. **Autosave hot zone (3 sites, orchestrator-owned).** In
   `src/components/teams/use-team-save.ts`: at `:117` the React
   Compiler error — diagnose the exact unsupported construct from the
   verbose diagnostic, restructure minimally, and never suppress; the
   `while`-loop save guard (VG-044's save-after-leave guarantee) must
   keep its re-check-and-resave semantics. At `:161`
   `set-state-in-effect` — preserve the debounce and unmount flush;
   suppress with justification naming VG-044's guarantee if
   restructuring would risk it. At `:29`
   `query-mutation-missing-invalidation` — the mutation deliberately
   advances the cache with `setQueryData` (the comment at lines
   125-127 records why: the live draft is local state and invalidation
   would refetch on every autosave), so suppress with that
   justification. Check: a fresh scan reports the file clean or only
   justified suppressions; `pnpm build` passes — the React Compiler
   runs in the build.

8. **Final sweep.** `pnpm lint` exits 0 (both tools). A fresh
   `pnpm exec react-doctor -y` reports zero findings. Full `pnpm test`.
   `pnpm build`. `pnpm exec oxfmt --check <changed files>`. Append the
   completion log, set the ticket to `completed`, and hand the lane to
   the developer for review.

## Verification

- Focused suites, run after steps 2, 3, 4, 5, 6, and 7 — the
  `--tsconfig` flag is mandatory:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json \
    src/lib/chats/stream.test.ts src/lib/chats/history.test.ts \
    src/lib/teams/advisor-suggest.test.ts src/lib/teams/advisor-suggest-validation.test.ts \
    src/lib/teams/advisor-tools/*.test.ts \
    src/components/chat/SuggestionButtons.test.tsx
  ```

- `pnpm lint` — exits 0 at step 8; intermediate runs show each step's
  claimed counts.
- `pnpm exec react-doctor -y` — a fresh full scan reports zero findings
  at step 8.
- `pnpm test` — the full suite at step 8.
- `pnpm build` — at steps 6, 7, and 8; mandatory after touching
  `use-team-save.ts` because the React Compiler and SSE generator types
  break silently.
- `pnpm exec oxfmt --check <changed files>` — at step 8.

## Rollback and risks

- **One worktree branch.** Reverting the ticket means discarding the
  branch; reverting one batch means reverting its commit. Commit after
  each numbered step so review can bisect.
- **Zod behavior drift** (step 2): the migration must not change any
  validation outcome. The advisor and SuggestionButtons suites are the
  containment.
- **Scheduling changes** (step 5): parallelizing the wrong await could
  change the bounded resolver's behavior or per-slot ordering. Only
  already-created promises may be parallelized; the deadline and
  reliability suites are the containment, and deliberate sequential
  loops get suppressions instead of rewrites.
- **Autosave hot zone** (step 7): the compiler restructure must keep
  VG-044's save-after-leave guarantee. The build's compiler pass is the
  gate, and the while-loop's re-check semantics get a written rationale
  in the completion log.
- **A new lint gate** (step 1): `blocking: "warning"` makes any
  react-doctor finding fail lint from now on. The config disables the
  network-dependent checks (score API, supply chain) so the gate stays
  deterministic and offline.
- **Out-of-scope discoveries** become new tickets in `grooming`, never
  additions to this plan.

## Completion log (2026-12-21)

**What changed.** Nine commits on the lane branch, base dcf120e to
eaf158b: the docs (5983225), the install and gate (53e50c5), the zod
migration (4bea04c), the loop lookups (a78645f), the test-clone
suppressions (d1e4b7a), the async sequencing (7ac5ed4), the UI singles
(7e6eb90), and the autosave hot zone (eaf158b). All 63 hand-written
findings from the 2026-12-21 scan are cleared: 23 zod
`.strict()` → `z.strictObject()` swaps with identical validation
outcomes; 15 loop lookups rebuilt as prebuilt Sets and Maps; 6
test-file JSON clones suppressed as deliberate storage simulations;
9 async-sequencing sites (3 parallelized strictly over already-created
promises with index ordering preserved, 5 suppressed naming the
bounded resolver's deadline budget, 1 refactored); 9 UI singles
(export moves to `suggestion-button-values.ts`, an Intl hoist, two
static-list key suppressions, two complexity extractions, two cache
invalidations); and the autosave hot zone, whose React Compiler error
was fixed by moving the save loop into the module-scope
`persistTeamSnapshot` — the try/finally the compiler cannot lower now
lives outside the compiled hook, with the re-check-and-resave
semantics intact.

**Deviations from the plan.**

1. **Parallel execution.** Steps 2-4 ran as three parallel fixer
   lanes and steps 5-6 as two, partitioned by disjoint file scopes;
   commits kept the plan's step order, and every wave was reconciled
   with both scanners, the focused suites, and the build before
   committing.
2. **Suppression mechanics.** Stacked next-line directives from
   different tools do not both bind — neither scanner skips directive
   comment lines. The lane standardized on: one tool's next-line
   directive directly above the code, and oxlint's block form
   (`/* eslint-disable ... */ ... /* eslint-enable */`) when both
   tools must cover the same line. Six test sites were converted to
   that pattern after the clone lane's insertions broke the
   pre-existing oxlint suppressions.
3. **Wave-1 fallout, fixed at reconciliation.** Six broken oxlint
   suppressions (restored via block form), three useless
   `?? []` collection arguments introduced by the lookup lane
   (removed — `new Set(undefined)` is already empty), and one
   exhaustive-deps heuristic warning triggered by the autosave
   extraction (data refs passed to a module function are now read at
   unmount by design; suppressed with the VG-044 rationale after the
   pre-extraction file proved the identical cleanup code clean).
4. **The autosave effect.** Both the status machine's set-state
   findings carry block-level suppressions naming VG-044's
   save-after-leave guarantee, and the mutation's cache handling
   carries a suppression naming the deliberate `setQueryData` advance
   (the comment at the advance site documents why invalidation would
   refetch over the live draft on every autosave).
5. **Build environment.** As in VG-052, the build was verified with
   the VG-050-documented non-secret placeholder `.env.local`
   (gitignored, never committed).

**Verification evidence (final sweep, committed state).**

- `pnpm lint` — exit 0: oxlint clean and react-doctor clean through
  the new gate.
- `pnpm exec react-doctor -y --no-score` — `No issues found!`,
  exit 0.
- `pnpm test` — exit 0, 218 tests, 218 pass, 0 fail.
- `pnpm build` — exit 0 (type check, Vite bundle, and the React
  Compiler pass over the extracted autosave).
- `pnpm exec oxfmt --check` over all 32 changed TypeScript files —
  exit 0.
