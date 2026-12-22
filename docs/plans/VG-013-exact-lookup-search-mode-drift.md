---
ticket: VG-013
title: "Stop isSearchRequest from flipping exact lookups into searches"
---

## Goal

`lookup_battle_data` runs an exact detail lookup whenever a `query` is present, no
matter which filter fields arrive alongside it. Filter fields (`types`, `category`,
`learnsMove`, `ability`, `limit`) sent with a `query` are rejected with a structured
response instead of silently flipping the call into a truncated search. The exact path
echoes `mode: "lookup"`, true searches behave as today, and the contract doc states the
rule in the same commit.

## Current behavior

- **Mode decision:** `isSearchRequest` returns true when `query` is absent or when any
  of `types`, `category`, `learnsMove`, `ability`, or `limit` is present
  (`src/lib/teams/advisor-tools/lookup-battle.ts:43-52`). `lookupBattleData` dispatches
  on it (`lookup-battle.ts:244-246`). `kind` and `regulation` do not flip the mode.
- **Schema exposure:** the tool's `inputSchema` is a flat `strictObject` where `query`,
  `types`, `category`, `learnsMove`, `ability`, and `limit` are all optional with no
  per-mode restriction
  (`src/lib/teams/advisor-tools/advisor-tool-definitions.ts:96-134`).
- **The flip in practice:** `lookup_battle_data({ query: "Sacred Fire", limit: 5 })`
  routes to `runSearchBattleData`
  (`src/lib/teams/advisor-tools/lookup-search.ts:270-310`), which slices results to
  `limit` (default 10, capped at 20) (`lookup-search.ts:216`, `lookup-search.ts:239`)
  and returns `status: "search_results"` with a `truncated` flag
  (`lookup-search.ts:241-266`). The exact path would instead return `status: "found"`
  with the full entry detail (`lookup-battle.ts:180-194`).
- **Mode echo:** the output schema already carries an optional `mode` field with
  `"lookup"` and `"search"` variants
  (`advisor-tool-definitions.ts:71`). Search mode sets `mode: "search"` today
  (`lookup-search.ts:242`); the exact path sets no `mode`.
- **Contract framing:** the tool description promises exact lookups and a separate
  bounded search (`advisor-tool-definitions.ts:91-95`), and says unknown filters are
  "reported and never guessed" (`advisor-tool-definitions.ts:94`). The architecture doc
  describes the lookup-versus-search split (`docs/ai-advisor-tools.md:19`) but does not
  mention that filter fields flip the mode.

## Implementation steps

All changes run in the ticket's worktree, one commit for code, tests, and the two
contract surfaces.

1. **Reroute the mode decision in
   `src/lib/teams/advisor-tools/lookup-battle.ts`.** Replace `isSearchRequest`
   (`lookup-battle.ts:43-52`) and the dispatch (`lookup-battle.ts:244-246`) so that:
   - search mode runs only when `input.query === undefined`;
   - with a `query` present and any of `types`, `category`, `learnsMove`, `ability`,
     or `limit` also present, return a structured response before any dispatch:
     `status: "invalid_input"`, reason `filters_with_exact_query`, a message naming the
     conflicting fields, and `meta: baseMeta` — mirroring the structured guards the
     search path already returns (`lookup-search.ts:44-89`, `lookup-search.ts:91-137`);
   - `kind` and `regulation` stay accepted alongside a `query`, exactly as the exact
     path consumes them today (`lookup-battle.ts:66-92`, `lookup-battle.ts:264`).
   **Decision — reject, not ignore.** The spec leaves this open; the code settles it.
   The contract's stated posture is to report, never to guess
   (`advisor-tool-definitions.ts:94`), every neighbouring guard returns a structured
   `invalid_input` / `unknown_reference` response rather than dropping input silently
   (`lookup-search.ts:44-137`), and silently ignoring `limit` would tell the model the
   filter applied when it did not. A rejection lets the model drop the filters and
   retry the exact lookup in one turn.

2. **Echo `mode: "lookup"` on the exact path in the same file.** Add
   `mode: "lookup"` to the responses the exact path builds:
   `buildAmbiguousResponse` (`lookup-battle.ts:162-178`),
   `buildLookupSingleMatchResponse` (`lookup-battle.ts:180-194`),
   `buildNoMatchResponse` (`lookup-battle.ts:196-236`), and the inline empty-query
   response (`lookup-battle.ts:250-252`). The output schema already allows the value
   (`advisor-tool-definitions.ts:71`). Search mode keeps setting `mode: "search"`
   (`lookup-search.ts:242`) unchanged. Why: the spec requires the chosen mode to be
   visible in results so the old flip could never hide again.

3. **Sync the tool description and the architecture doc in the same change.**
   In `src/lib/teams/advisor-tools/advisor-tool-definitions.ts:91-95`, extend the
   description with the mode rule: an exact lookup keeps a query exact — search filters
   require a call with no `query`. Optionally tighten the `query` field meta
   (`advisor-tool-definitions.ts:97-99`) with the same one-line rule; the filter-field
   metas already say "Search filter" / "Search result limit". In
   `docs/ai-advisor-tools.md:19`, add a sentence to the `lookup_battle_data` row
   stating the rule. Why: the advisor tool contract governs; description and doc must
   change in the same commit as the behavior (`vgclaw-advisor-changes` skill).

4. **Update the one existing test that asserts the old flip.**
   `src/lib/teams/advisor-tools/repairs-reference.test.ts:173-183` sends
   `{ query: "a", limit: 2 }` and asserts `search_results` with `limit: 2` — the exact
   combination this ticket removes. Convert the limit coverage to a filter-only search
   input the suite already uses elsewhere (for example
   `{ kind: "species", learnsMove: "Ice Beam", limit: 2 }`) and add an assertion that
   `{ query: "a", limit: 2 }` now returns `invalid_input` with reason
   `filters_with_exact_query`. Why: the spec's constraints say search coverage stays
   green; this single case is the one the ticket itself redefines, so it must move with
   the change, not block it. All other cases in the file keep passing unchanged —
   `{ limit: 3 }` with no query still enters search mode and still yields the
   `empty_search` → `invalid_input` guard (`repairs-reference.test.ts:34`,
   `lookup-search.ts:54-69`).

5. **Add the regression suite `src/lib/teams/advisor-tools/lookup-battle.test.ts`.**
   Using the same `createFakeResolver` harness as `repairs-reference.test.ts:20`:
   - `{ query: "Sacred Fire", limit: 5 }` returns `status: "invalid_input"` with
     reason `filters_with_exact_query`, no `mode`, and no `truncated` flag — the
     rejection fires before any dispatch (step 1), so neither the lookup builders
     (step 2) nor the search path run. If the fake package data does not carry
     Sacred Fire, substitute a move the suite already resolves (for example
     `Ice Beam`, proven at `repairs-reference.test.ts:137`) and keep the same
     assertions. This is the spec's regression example: under the step-1 reject
     decision it asserts the structured rejection, not a found response — the
     wording tension with the spec and ticket text stands for the developer's
     accept review; this plan does not rewrite those documents.
   - `{ query: "Sacred Fire" }` with no filters (or `{ query: "Ice Beam" }`,
     whichever resolves in the harness) returns `status: "found"` with the full move
     detail and `mode: "lookup"`, and no `truncated` flag — this query-only shape is
     where the spec example's found-plus-`mode` regression lives under the reject
     decision.
   - A true search with no query (for example
     `{ kind: "species", learnsMove: "Ice Beam" }`) still returns
     `status: "search_results"` with `mode: "search"`.
   - `{ query: "Ice Beam", ability: "Some Ability" }` returns the
     `filters_with_exact_query` rejection, proving the rule covers every filter
     field, not just `limit`.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/repairs-reference.test.ts src/lib/teams/advisor-tools/lookup-battle.test.ts` — the `--tsconfig` flag is mandatory; without it JSX suites fail with "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm test` — the spec requires the full suite before claiming done; `package-data-backup.test.ts:135,314` and `repairs-preview.test.ts:193` send query-only inputs through the same router and must stay green.

## Rollback and risks

- **Revert path:** the change is one routing function, four response builders, tool
  description text, one doc row, and two test files. `git revert` of the commit
  restores the old flip behavior with no data or schema involvement (no database
  migration).
- **Advisor friction:** the model may send query+filter combinations and now receives
  a rejection it did not see before. The structured message names the conflicting
  fields, so the model can retry without them in the same conversation. If the advisor
  repeatedly stumbles, that is a prompt-guidance problem, not a routing one.
- **Follow-up ticket worth filing:** if post-merge chat logs show the model retrying
  with filters still attached, file a small ticket to teach the advisor prompt the
  mode rule directly (one paragraph in the advisor system prompt). Do not fold it into
  this plan.

## Completion log

Executed 2026-12-21 in worktree
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-013-exact-lookup-search-mode-drift`
on branch `VG-013-exact-lookup-search-mode-drift`.

This run used the amended plan version in which step 5's first regression case
expects `invalid_input` (`filters_with_exact_query`) for a query sent with `limit`.
The amendment was made in the main checkout before execution, and the amended plan
and its spec were committed with the work.

### What changed

- **Mode routing (`src/lib/teams/advisor-tools/lookup-battle.ts`):** Replaced
  `isSearchRequest` with `findExactQueryFilterConflicts`. `lookupBattleData` now
  enters search mode only when `query === undefined`. With a `query` present, any
  of `types`, `category`, `learnsMove`, `ability`, or `limit` returns
  `status: "invalid_input"`, `reason: "filters_with_exact_query"`, a message naming
  the conflicting fields, and `meta: baseMeta` before any dispatch. `kind` and
  `regulation` are still accepted with a query.
- **Mode echo (`src/lib/teams/advisor-tools/lookup-battle.ts`):** Exact-path
  responses now set `mode: "lookup"`: ambiguous, found, all no-match branches,
  empty query, and the unsupported-URL response in `resolveLookupKinds`. Search
  mode still sets `mode: "search"`.
- **Contract text (`src/lib/teams/advisor-tools/advisor-tool-definitions.ts`,
  `docs/ai-advisor-tools.md`):** The tool description and `query` field
  description state the mode rule. The `lookup_battle_data` row in the
  architecture doc states the rejection rule and the echoed `mode` values.
- **Tests:** Updated the limit case in
  `src/lib/teams/advisor-tools/repairs-reference.test.ts` to use the filter-only
  search `{ kind: "species", learnsMove: "Ice Beam", limit: 2 }` and added an
  assertion that `{ query: "a", limit: 2 }` returns `invalid_input` with reason
  `filters_with_exact_query`. Added
  `src/lib/teams/advisor-tools/lookup-battle.test.ts` covering the query-plus-limit
  rejection, the filter-free exact lookup, a true no-query search, and rejection
  for every filter field.

### Deviations

- **Regression fixture:** The fake package data does not carry Sacred Fire.
  Per step 5's substitution instruction, the suite uses `Ice Beam` for the
  filter-free `found` case, and also for the query-plus-limit rejection case.
- **Unsupported-URL response:** Added `mode: "lookup"` to the
  `unsupported_url_reference` response in `resolveLookupKinds` as well, so every
  exact-path response echoes the mode. Step 2 listed the four builders and the
  empty-query response explicitly; this adds the one remaining exact-path guard
  response.

### Verification evidence

All commands ran inside the worktree.

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/repairs-reference.test.ts src/lib/teams/advisor-tools/lookup-battle.test.ts` — exit status 0. 9 tests passed, 0 failed.
  - The first run failed only on the Sacred Fire lookup returning
    `not_in_reference_snapshot`; substituting `Ice Beam` fixed it and the re-run
    passed.
- `pnpm lint` — exit status 0 (`oxlint` and `react-doctor`, no issues).
- `pnpm test` — exit status 0. 246 tests passed, 0 failed.
- `pnpm exec oxfmt src/lib/teams/advisor-tools/lookup-battle.ts src/lib/teams/advisor-tools/advisor-tool-definitions.ts src/lib/teams/advisor-tools/repairs-reference.test.ts src/lib/teams/advisor-tools/lookup-battle.test.ts` — exit status 0; formatted the changed files.
