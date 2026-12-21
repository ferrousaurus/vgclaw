---
kind: spec
ticket: VG-052
verified: 2026-12-21
---

# Enable oxlint pedantic and style rules

**Purpose:** Turn on oxlint's pedantic and style rule categories with a
confirmed exclusion list, and fix everything they report in hand-written
code. **Reader:** the developer reviewing this spec, and the session that
plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Lint configuration.** `oxlint.config.ts:1-12` enables plugins `react`,
  `react-perf`, `promise`, `vitest`, `typescript`, `oxc` plus two explicit
  rule sets: `react/rules-of-hooks` and the strict rules of
  `eslint-plugin-react-you-might-not-need-an-effect`. No `categories` key
  is set, so oxlint runs its default category (`correctness`) only;
  pedantic and style stay off. Because the `plugins` list replaces
  oxlint's defaults, it also drops `unicorn`, a plugin oxlint enables by
  default.
- **Lint script.** `package.json:15-15` runs `"lint": "oxlint"`. Baseline
  `pnpm lint` exits 0 today.
- **Test-runner mismatch.** `package.json:16-16` runs tests through
  `node:test` (`tsx --test`), but the config enables the `vitest` plugin.
  With the style category on, vitest rules misfire on those suites:
  `vitest/no-import-node-test` reports 33 errors in the dry run.
- **Generated files are linted.** The config sets no `ignorePatterns`, so
  generated code is checked today. With the new categories on,
  `src/clients/pokeapi/**` and `src/routeTree.gen.ts` would contribute 633
  diagnostics that the next codegen run overwrites.
- **Bloat the new rules catch** (measured in the ticket's Evidence
  section):
  - `src/routes/api/chat.ts:59-59` starts a 171-line POST handler that
    gates authorization, rate limit, stream lease, and spend budget in
    one body.
  - `src/components/utils/ThemeModal.tsx:11-123` is one component whose
    JSX nests to depth 7 (`src/components/utils/ThemeModal.tsx:113-123`).
  - `src/lib/teams/advisor-tools/roster-inspection.ts:115-115` starts
    `inspectRoster`, a function past every size limit in a 556-line
    file. It pre-resolves every reference promise up front so a bounded
    resolver can schedule them concurrently
    (`src/lib/teams/advisor-tools/roster-inspection.ts:123-134`).
- **Fix scope, measured.** With the ticket's proposed config: 1,166
  findings in hand-written code. `oxlint --fix` clears 707 across 73
  files; 459 need hand fixes (largest: `require-await` 111, JSX depth 41,
  nested ternaries 39, unnamed capture groups 37).

## Required end state

Every item mirrors the ticket's `## Acceptance Criteria`:

- **Configuration.** `oxlint.config.ts` enables `correctness`,
  `pedantic`, and `style` at `"error"` across `eslint`, `react`,
  `react-perf`, `promise`, `typescript`, `oxc`, `unicorn`. `jsx-a11y`
  stays off, `vitest` is removed, `unicorn` is added, and
  `ignorePatterns` covers `src/clients/pokeapi/**` and
  `src/routeTree.gen.ts`.
- **Exclusions.** The 16 rules in the ticket's excluded-rules table stay
  off, each with its one-line reason as a comment in the config.
- **Thresholds.** The 9 configured rules use the ticket's Rule set
  settings: max-lines-per-function 150, max-statements 40, max-lines 500,
  max-params 5, jsx-max-depth 5, max-nested-calls 4, `T[]` arrays, `type`
  definitions, kebab + Pascal filenames.
- **Clean lint.** `pnpm lint` exits 0. Every finding in hand-written code
  is fixed or carries an inline suppression with a justification
  comment; zero unsuppressed findings remain.
- **Honest fixes.** The auto-fix pass is reviewed as a diff before
  commit. Size and nesting findings are resolved by extracting code —
  thresholds are not raised and findings are not suppressed to make lint
  pass.
- **Working software.** `pnpm test` and `pnpm build` pass after the
  fixes.
- **Sequencing.** This work lands before VG-053, which builds on the
  same files.

## Constraints

- **Chat streaming invariants** (`src/routes/api/chat.ts`,
  `src/lib/chats/*`): the POST-handler extraction preserves the gate
  order — fresh authorization from the database before the body is
  parsed (`src/routes/api/chat.ts:60-62`), then rate limit, stream
  lease, and spend budget. Lease release keeps its `LimiterUnavailable`
  tolerance (`src/routes/api/chat.ts:44-54`). The SSE stream shape,
  per-chunk persistence, revision CAS, and structured error frames are
  unchanged; changing the stream shape is a contract change and out of
  scope.
- **Advisor invariants** (`src/lib/teams/advisor-tools/*`,
  `src/lib/teams/advisor-suggest.ts`): tools stay read-only. This ticket
  fixes style, not behavior, so the tool contract
  (`docs/ai-advisor-tools.md`) does not change. The dataset builds at
  import time (`src/lib/teams/advisor-tools/data.ts`); fixes add no
  import-time work. Any refactor of `roster-inspection.ts:123-134` keeps
  the up-front promise pre-resolution and per-slot result ordering
  exactly. Memoized failure semantics (a failed lookup cached per name)
  are untouched.
- **Emerald UI** (`docs/ui-elements.md`): component extraction changes
  no rendered geometry, theme colors, or accessibility attributes. The
  ThemeModal radio-group semantics
  (`src/components/utils/ThemeModal.tsx:82-123`) survive any split.
- **Generated files.** Never hand-edit `src/clients/pokeapi/**` or
  `src/routeTree.gen.ts`; ignore them in the config instead.
- **`require-await` (111 sites).** Removing `async` changes how a
  function throws — a synchronous throw instead of a rejected promise.
  Each site gets a case-by-case decision backed by the focused suites.
- **Scope.** One ticket, one problem: an out-of-scope issue discovered
  along the way becomes a new ticket in `grooming`, never a quiet
  addition. The rule set is settled — the developer confirmed the
  curated exclusions and error severity on 2026-12-21.
- **Formatting.** `pnpm exec oxfmt <changed files>` runs on changed
  files only; generated code is never reformatted.

## Verification

- `pnpm lint` exits 0 — this also proves zero unsuppressed findings.
- `pnpm test` — the full suite passes.
- Focused suites for the touched areas, with the mandatory
  `--tsconfig tsconfig.app.json` flag:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json \
    src/lib/chats/stream.test.ts src/lib/chats/history.test.ts \
    src/lib/teams/advisor-suggest.test.ts src/lib/teams/advisor-context.test.ts \
    src/lib/teams/advisor-tools/*.test.ts \
    src/components/chat/SuggestionButtons.test.tsx
  ```

- `pnpm build` — mandatory after touching `src/routes/api/chat.ts`,
  because SSE generator types break silently.
- Format check on the changed files: `pnpm exec oxfmt --check <files>`.
