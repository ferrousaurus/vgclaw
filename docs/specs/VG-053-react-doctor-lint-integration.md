---
kind: spec
ticket: VG-053
verified: 2026-12-21
---

# Run react-doctor in the lint script

**Purpose:** Wire react-doctor into `pnpm lint` with a committed config,
then clear every finding its scan reports so the gate stays green.
**Reader:** the developer reviewing this spec, and the session that plans
and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Lint script.** `package.json:15-15` runs `"lint": "oxlint"` —
  react-doctor is not wired in, not pinned in `devDependencies`
  (`package.json:53-85`), and no `doctor.config.json` exists.
- **Fresh scan, 2026-12-21, post-VG-052 code** (react-doctor 0.9.23, 203
  files): **64 issues — 1 error and 63 warnings.** Performance holds the
  error and 29 warnings; Maintainability 27; Bugs 7. Security and
  Accessibility report nothing.
- **Drift from the ticket's filing scan.** VG-052's extraction wave
  resolved 25 of the original 89 findings — all four giant components,
  five high-complexity sites, thirteen `only-export-components` sites,
  one of the two React Compiler errors, the duplicate-JSX subtree, and
  both hand-written JSON-clone sites — and moved the rest into the new
  sibling files. The fix scope grounds on the fresh scan, not the
  filing locations.
- **The one remaining error blocks the React Compiler** at
  `src/components/teams/use-team-save.ts:117-117` (moved from
  `src/routes/teams/$teamId.tsx:272` by VG-052). The Compiler cannot
  optimize the autosave path until its syntax changes.
- **The remaining findings by rule:**

| Rule | Count | Representative locations |
| --- | ---: | --- |
| `zod-v4-no-deprecated-schema-apis` | 23 | `src/lib/teams/advisor-suggest.ts:44-87`, `src/lib/teams/advisor-tools/advisor-tool-definitions.ts:96-347`, `src/lib/teams/suggestion-values.ts:29-55` |
| `js-set-map-lookups` | 15 | `src/lib/teams/advisor-tools/candidates-scoring.ts:79-229`, `src/lib/teams/advisor-tools/lookup-search-collectors.ts:46-129`, `src/components/teams/SlotMovesGrid.tsx:42` |
| `async-await-in-loop` | 5 | `src/lib/teams/advisor-tools/roster-slot-inspection.ts:336`, `src/lib/teams/advisor-tools/lookup-battle.ts:137`, plus 1 in a generated file (`src/clients/pokeapi/client/utils.gen.ts:131`) |
| `no-json-parse-stringify-clone` | 6 | all in test files: `src/lib/chats/stream.test.ts:60-261`, `src/lib/teams/advisor-suggest-validation.test.ts:27-29`, `src/lib/teams/stored-roster.test.ts:23-66` |
| `only-export-components` | 2 | `src/components/chat/SuggestionButtons.tsx:31-131` |
| `query-mutation-missing-invalidation` | 3 | `src/components/teams/use-team-save.ts:29`, `src/components/utils/AuthModal.tsx:13`, `src/components/utils/ThemeProvider.tsx:178` |
| `no-array-index-as-key` | 2 | `src/components/chat/index.tsx:86`, `src/components/teams/TeamEditorPartyRail.tsx:84` |
| `no-high-complexity-react-function` | 2 | `src/components/utils/AdminModalChatCapsSection.tsx:24`, `src/components/utils/AppHeader.tsx:257` |
| `server-sequential-independent-await` | 2 | `src/lib/teams/advisor-tools/preview.ts:244`, `src/lib/teams/advisor-tools/roster-slot-inspection.ts:407` |
| `async-parallel` | 1 | `src/lib/teams/advisor-tools/preview.ts:239` |
| `js-hoist-intl` | 1 | `src/components/chat/TeamChatsListView.tsx:15` |
| `set-state-in-effect` | 1 | `src/components/teams/use-team-save.ts:161-161` |
| `async-await-in-loop` error class | — | the error above is `react-hooks-js/todo`, counted once |

## Required end state

Every item mirrors the ticket's `## Acceptance Criteria`:

- **Dependency and config.** `react-doctor` is a pinned devDependency,
  and `doctor.config.json` is committed with: `ignore.files:
  ["src/clients/pokeapi/**", "src/routeTree.gen.ts"]` (generated —
  regenerated, never hand-fixed), `noScore: true`, `supplyChain: {
  enabled: false }` (lint must not depend on a network service), and
  `blocking: "warning"` (any finding fails lint).
- **Lint script.** `package.json:15-15` becomes
  `"lint": "oxlint && react-doctor -y"` and exits 0.
- **Clean scan.** Every finding from the 2026-12-21 scan is fixed in
  hand-written code, or suppressed inline with a justification comment.
  A fresh `pnpm exec react-doctor -y` reports zero findings.
- **Compiler error.** The `react-hooks-js/todo` finding at
  `src/components/teams/use-team-save.ts:117` is fixed by changing the
  code, not by suppression.
- **Behavior preserved.** The zod-3 → zod-4 API migration changes no
  validation outcome: the advisor and chat suites pass.
- **Working software.** `pnpm test` and `pnpm build` pass.

## Constraints

- **Autosave invariants** (`src/components/teams/use-team-save.ts`):
  the debounce, the in-flight flush guard, and the unmount flush are
  load-bearing (VG-044's unmount-save guard). The Compiler-syntax fix
  at line 117 and the `set-state-in-effect` finding at line 161 must
  preserve them; if restructuring the debounce effect would risk the
  save-after-leave guarantee, suppress the react-doctor finding with a
  justification naming that guarantee instead.
- **Advisor invariants** (`src/lib/teams/advisor-suggest.ts`,
  `src/lib/teams/advisor-tools/*`, `src/lib/teams/suggestion-values.ts`):
  tools stay read-only and the contract (`docs/ai-advisor-tools.md`) is
  unchanged — the zod migration swaps deprecated API calls for
  behavior-identical zod-4 forms, nothing more. Memoized-failure and
  deadline semantics are untouched. The set/Map lookup conversions
  (`js-set-map-lookups`) must not reorder resolution or alter result
  ordering.
- **Emerald UI** (`docs/ui-elements.md`): the complexity extraction at
  `src/components/utils/AdminModalChatCapsSection.tsx:24` and
  `src/components/utils/AppHeader.tsx:257` changes no rendered
  geometry or accessibility attributes.
- **Chat suites** (`src/lib/chats/stream.test.ts`): the JSON-clone
  findings in test files are fixed only where the test does not depend
  on JSON round-trip semantics; otherwise suppress inline with a
  justification naming the dependency.
- **Generated files.** Never hand-edit `src/clients/pokeapi/**` or
  `src/routeTree.gen.ts`; the config ignores them, which also clears
  the one generated-file finding.
- **Formatting.** `pnpm exec oxfmt <changed files>` on changed files
  only.

## Verification

- `pnpm lint` — runs oxlint then react-doctor and exits 0.
- `pnpm exec react-doctor -y` — a fresh full scan reports zero findings.
- `pnpm test` — the full suite passes.
- Focused suites after the zod and mutation waves, with the mandatory
  `--tsconfig tsconfig.app.json` flag:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json \
    src/lib/chats/stream.test.ts src/lib/chats/history.test.ts \
    src/lib/teams/advisor-suggest.test.ts src/lib/teams/advisor-suggest-validation.test.ts \
    src/lib/teams/advisor-tools/*.test.ts \
    src/components/chat/SuggestionButtons.test.tsx
  ```

- `pnpm build` — mandatory after touching `use-team-save.ts`: the React
  Compiler and SSE generator types break silently.
- Format check on the changed files: `pnpm exec oxfmt --check <files>`.
