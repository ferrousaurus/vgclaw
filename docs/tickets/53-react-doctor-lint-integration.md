---
id: VG-053
name: "Run react-doctor in the lint script"
description: "react-doctor's initial scan reports 89 issues, including two errors that stop the React Compiler from optimizing two files. Add react-doctor to the lint script with a committed config, then fix every initial finding so lint stays green."
category: infrastructure
severity: medium
priority: 7
urgency: 6
effort: L
status: in-progress
files:
  - package.json:15-15
  - src/components/teams/use-team-save.ts:117-161
  - src/lib/teams/advisor-suggest.ts:44-87
  - src/components/chat/SuggestionButtons.tsx:18-131
  - src/components/utils/AdminModalChatCapsSection.tsx:24-24
  - src/lib/teams/advisor-tools/preview.ts:239-244
related: [VG-052]
dependencies: []
---

## Description

react-doctor — a scanner for React correctness, performance, security,
accessibility, and maintainability — scanned 140 files (version 0.9.23) and
reported **89 issues: 2 errors and 87 warnings**. Performance holds the
2 errors and 31 warnings; Maintainability 50 warnings; Bugs 6 warnings.
Security and Accessibility reported nothing on this run.

The 2 errors matter most. The React Compiler, enabled through
`babel-plugin-react-compiler` in `package.json`, cannot optimize
`src/components/utils/ThemeProvider.tsx:166` and
`src/routes/teams/$teamId.tsx:272` until their syntax changes.

This ticket makes the scan part of `pnpm lint` and fixes the backlog:

- **Dependency.** Add `react-doctor` to `devDependencies`, pinned. The
  vendor's setup command (`pnpm dlx react-doctor install --yes`) also
  writes agent skill files and a `doctor` script; if the lane uses it,
  review everything it writes before committing.
- **Config.** Commit `doctor.config.json` with: `ignore.files:
  ["src/clients/pokeapi/**", "src/routeTree.gen.ts"]` (generated files —
  hand edits would be overwritten), `noScore: true` (lint must not call the
  score API), `supplyChain: { enabled: false }` (lint must not depend on a
  network service), and `blocking: "warning"` (any finding fails lint).
- **Script.** `"lint": "oxlint && react-doctor -y"`. The `-y` flag skips
  the project prompt in non-interactive runs.
- **Scope.** All 89 findings are in scope. One of them lives in a generated
  file and disappears with the ignore, so the fix scope is 88 findings in
  hand-written code.

Generated files are ignored, not fixed — change `openapi-ts.config.ts`, not
generated files.

## Acceptance Criteria

- `react-doctor` is a pinned devDependency and `doctor.config.json` is
  committed.
- `pnpm lint` runs oxlint then react-doctor and exits 0.
- Every finding listed in the evidence below is fixed in hand-written code,
  or suppressed inline with a justification comment. A fresh
  `pnpm exec react-doctor -y` reports zero findings.
- The React Compiler errors at `src/components/utils/ThemeProvider.tsx:166`
  and `src/routes/teams/$teamId.tsx:272` are fixed by changing the code, not
  by suppression.
- The zod migration (23 deprecated zod-3 API sites, for example
  `src/lib/teams/advisor-suggest.ts:34-60`) preserves behavior: the advisor
  and chat suites pass.
- `pnpm test` and `pnpm build` pass.
- This ticket lands after VG-052. Both touch the same components; VG-052's
  mechanical fixes land first, and its size limits share the extraction
  work that `no-giant-component` and `no-high-complexity-react-function`
  demand here.

## Evidence

Initial scan: `pnpm dlx react-doctor@latest -y --no-score --verbose`, at
version 0.9.23. 89 issues across 15 rules:

| Rule | Count | Representative locations |
| --- | --- | --- |
| `react-doctor/zod-v4-no-deprecated-schema-apis` | 23 | `src/lib/teams/advisor-suggest.ts:34-60`, `src/lib/teams/advisor-tools/roster-patch.ts:11-34` |
| `react-doctor/js-set-map-lookups` | 15 | `src/components/teams/PartySlotCard.tsx:247`, `src/lib/teams/advisor-tools/lookup.ts:400-465` |
| `react-doctor/only-export-components` | 15 | `src/components/teams/PartySlotCard.tsx:39-194` |
| `react-doctor/no-json-parse-stringify-clone` | 9 | `src/lib/teams/advisor-tools/index.ts:114-115`, 7 in test files |
| `react-doctor/no-high-complexity-react-function` | 7 | `src/components/utils/AdminModal.tsx:36`, `src/routes/teams/index.tsx:43` |
| `react-doctor/async-await-in-loop` | 4 | `src/lib/teams/advisor-tools/lookup.ts:134`, `src/lib/teams/advisor-tools/roster-inspection.ts:325`, 1 in a generated file |
| `react-doctor/no-giant-component` | 4 | `src/routes/teams/$teamId.tsx:154`, `src/components/teams/PartySlotCard.tsx:338` |
| `react-hooks-js/todo` (errors) | 2 | `src/components/utils/ThemeProvider.tsx:166`, `src/routes/teams/$teamId.tsx:272` |
| `react-doctor/query-mutation-missing-invalidation` | 3 | `src/components/utils/AuthModal.tsx:13`, `src/routes/teams/$teamId.tsx:193` |
| `react-doctor/no-array-index-as-key` | 2 | `src/components/chat/index.tsx:145`, `src/routes/teams/$teamId.tsx:641` |
| `react-doctor/async-parallel` | 1 | `src/lib/teams/advisor-tools/preview.ts:233` |
| `react-doctor/server-sequential-independent-await` | 1 | `src/lib/teams/advisor-tools/preview.ts:238` |
| `react-doctor/duplicate-jsx-subtree` | 1 | `src/routes/teams/$teamId.tsx:89` |
| `react-doctor/js-hoist-intl` | 1 | `src/components/chat/TeamChats.tsx:68` |
| `react-hooks-js/set-state-in-effect` | 1 | `src/routes/teams/$teamId.tsx:316` |

The maintainability findings point at the same four components that
VG-052's size limits flag (`src/routes/teams/$teamId.tsx:154-316`,
`src/components/teams/PartySlotCard.tsx:338-338`,
`src/components/utils/AdminModal.tsx:36-36`, `src/routes/teams/index.tsx:43`).
The extraction work is shared, which is why the sequencing note matters.

For findings that are wrong or intentionally accepted, suppress inline with
a justification comment (for example
`// react-doctor-disable-next-line react-doctor/no-derived-state`) rather
than disabling the rule project-wide.

**Drift, 2026-12-21.** VG-052's extraction wave landed between the filing
scan and this ticket's spec. It resolved 25 of the 89 findings — all four
giant components, five high-complexity sites, thirteen
`only-export-components` sites, one of the two React Compiler errors, the
duplicate-JSX subtree, and both hand-written JSON-clone sites — and moved
the rest into the new sibling files. A fresh scan on the merged code
reports 64 issues (1 error, 63 warnings). The spec at
`docs/specs/VG-053-react-doctor-lint-integration.md` grounds the fix scope
on that fresh scan; the table above records the filing-time locations.
