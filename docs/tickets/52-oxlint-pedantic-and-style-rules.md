---
id: VG-052
name: "Enable oxlint pedantic and style rules"
description: "Oxlint runs only correctness-category rules today, so lint never reports bloat: oversized functions, deep JSX nesting, nested ternaries, and unidiomatic code. Enable the pedantic and style categories at error severity with a short exclusion list, and fix everything they report in hand-written code."
category: infrastructure
severity: medium
priority: 7
urgency: 6
effort: L
status: in-progress
files:
  - oxlint.config.ts:1-12
  - package.json:15-15
  - src/routes/api/chat.ts:59-59
  - src/components/utils/ThemeModal.tsx:11-123
  - src/lib/teams/advisor-tools/roster-inspection.ts:115-556
related: [VG-053]
dependencies: []
---

## Description

`pnpm lint` runs oxlint with the correctness category plus two hand-picked
rule sets (`oxlint.config.ts:7-11`). The pedantic and style categories are
off, so the problems that make components hard to follow go unreported. A
dry run with both categories on, using the rule set below, reports
**1,166 findings in hand-written code**:

- **Oversized code:** 24 functions longer than 150 lines, 22 functions over
  40 statements, and 17 files over 500 lines. Examples:
  `src/routes/api/chat.ts:59-59` (POST handler, 171 lines) and
  `src/lib/teams/advisor-tools/roster-inspection.ts:115-556` (oversized
  function inside a 556-line file).
- **Deep JSX:** 41 trees nested deeper than five levels
  (`src/components/utils/ThemeModal.tsx:11-123`, nesting to depth 7).
- **Readability noise:** 425 unbraced branches, 64 negated conditions, 39
  nested ternaries.
- **Unidiomatic code:** 103 `Array<T>` spellings, 37 unnamed regex capture
  groups, 25 global-flag `.replace()` calls.

This ticket turns both categories on at error severity, keeps a documented
exclusion list of opinionated or misfiring rules, sets project thresholds,
and fixes everything reported. jsx-a11y is not enabled, per developer
direction. Generated files are excluded rather than fixed, because
regeneration would overwrite hand edits — change `openapi-ts.config.ts`,
not generated files.

The developer confirmed this rule set on 2026-12-21: curated exclusions
with error severity, react-doctor gating its full default scan (VG-053).

## Rule set

**Enabled.** `correctness`, `pedantic`, and `style` at `"error"`, across
plugins `eslint`, `react`, `react-perf`, `promise`, `typescript`, `oxc`,
`unicorn`. The existing `react/rules-of-hooks` and
`eslint-plugin-react-you-might-not-need-an-effect` strict rules stay on.

**Plugin changes.**

- **Add `unicorn`.** It is a default oxlint plugin, but the current
  `plugins` list overwrites the defaults and drops it. Its `prefer-*` rules
  carry most of the style category's value.
- **Drop `vitest`.** The project runs `node:test`, not vitest, and vitest
  style rules misfire on it: `vitest/no-import-node-test` alone reports 33
  errors.

**Excluded rules.** Each stays off, with its reason as a comment in
`oxlint.config.ts`:

| Rule | Hits | Reason |
| --- | --- | --- |
| `eslint/no-magic-numbers` | 1,630 | Flags nearly every numeric literal; still under development in oxlint. |
| `eslint/one-var` | 1,628 | Stock option merges consecutive declarations; worse readability. |
| `eslint/sort-keys` | 1,082 | Alphabetical object keys are pure churn. |
| `unicorn/no-null` | 769 | The codebase uses `null` deliberately (database rows, zod schemas). |
| `eslint/no-ternary` | 512 | Bans all ternaries; preference, not quality. |
| `eslint/func-style` | 366 | Both declarations and expressions are used legitimately. |
| `eslint/sort-imports` | 322 | Import reordering without formatter support; churn. |
| `eslint/require-unicode-regexp` | 182 | The `u` flag changes regex semantics; 182 risky edits for little gain. |
| `eslint/no-continue` | 85 | Preference. |
| `eslint/capitalized-comments` | 75 | Preference. |
| `eslint/id-length` | 70 | Polices identifier length. |
| `unicorn/no-negated-condition` | 64 | Duplicate of the eslint rule; keep one. |
| `eslint/init-declarations` | 38 | Forces initialization at declaration. |
| `unicorn/no-nested-ternary` | 30 | Duplicate of the eslint rule; keep one. |
| `react/jsx-props-no-spreading` | 13 | Spreading is used deliberately. |
| `eslint/no-inline-comments` | 4 | Bans trailing comments. |

**Configured rules.** Kept, with project thresholds — the stock values are
too strict to be useful:

| Rule | Setting | Stock | Hits left |
| --- | --- | --- | --- |
| `eslint/max-lines-per-function` | max 150 | 50 | 24 |
| `eslint/max-statements` | max 40 | 10 | 22 |
| `eslint/max-lines` | max 500 | 300 | 17 |
| `eslint/max-params` | 5 | 3 | 0 |
| `react/jsx-max-depth` | max 5 | 2 | 41 |
| `unicorn/max-nested-calls` | max 4 | 3 | 9 |
| `typescript/array-type` | stock (`T[]`) | — | 103 |
| `typescript/consistent-type-definitions` | `"type"` | `"interface"` | 0 |
| `unicorn/filename-case` | kebab + Pascal | kebab only | 0 |

`T[]` is already the majority style (178 sites against 46 `Array<T>`), and
no hand-written code declares an `interface`, so those two settings enforce
the existing convention instead of rewriting it.

**Generated files.** Add `ignorePatterns: ["src/clients/pokeapi/**",
"src/routeTree.gen.ts"]`. They contribute 633 diagnostics that the next
codegen run would overwrite.

## Acceptance Criteria

- `pnpm lint` exits 0 with the new configuration.
- The configuration enables `pedantic` and `style` at `"error"` for the
  seven listed plugins. `jsx-a11y` stays off, `vitest` is removed, and
  `unicorn` is added.
- Every excluded rule carries a one-line reason as a comment in
  `oxlint.config.ts`.
- Generated paths produce no diagnostics.
- Every finding in hand-written code is fixed or suppressed inline with a
  justification comment. Zero unsuppressed findings remain.
- The auto-fix pass (`pnpm exec oxlint --fix`) is reviewed as a diff before
  commit, not applied blind.
- Size and nesting findings (`max-lines-per-function`, `max-statements`,
  `max-lines`, `max-depth`, `jsx-max-depth`) are resolved by extracting
  code, not by raising thresholds or suppressing.
- `pnpm test` and `pnpm build` pass after the fixes.
- This ticket lands before VG-053. Both touch the same components, and
  these mostly mechanical fixes clear the noise first.

## Evidence

Dry run at oxlint 1.97.0 with the proposed config: **1,166 findings in
hand-written code.** `oxlint --fix` clears 707 of them across 73 files
(verified on a scratch copy of `src/`); **459 remain for hand fixing**:
`require-await` 111, `jsx-max-depth` 41, `no-nested-ternary` 39,
`prefer-named-capture-group` 37, `max-lines-per-function` 24,
`max-statements` 22, `max-lines` 17, `prefer-destructuring` 16,
`prefer-response-static-json` 14, `method-signature-style` 12,
`promise/avoid-new` 12, `prefer-await-to-then` 10, then 1–9 each for about
twenty further rules. `require-await` has no autofix on purpose: removing
`async` changes how a function throws, so each of the 111 needs a
case-by-case decision.

Without the exclusions, the same seven plugins at stock settings report
roughly 8,700 findings in hand-written code. The four noisiest excluded
rules alone account for about 5,100 of those.
