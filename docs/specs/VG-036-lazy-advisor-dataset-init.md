---
kind: spec
ticket: VG-036
verified: 2026-12-22
---

# Defer the advisor dataset build out of module scope

**Purpose:** this spec grounds ticket VG-036 against the current code so you can
review the required end state before planning. It covers the server-side advisor
dataset build only; the client bundle is VG-005's problem.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** 2026-12-22.

## Current behavior

**The dataset builds at import time.** `data.ts` registers the `@pkmn/dex`
Champions mod at module scope (`src/lib/teams/advisor-tools/data.ts:90`) and
then runs the full derived-map build at module scope: the Champions species
scan with per-species learnset extraction (`data.ts:202-211`, with
`learnsetMoveNames` iterating each learnset and calling `championsDex.moves.get`
per move at `data.ts:174-187`), the Mega-form map build (`data.ts:216-240`),
`pokemonByKey` (`data.ts:242-259`, which calls `learnsetMoveNames` a second time
per species at `data.ts:253`), `movesByKey` (`data.ts:306-324`),
`abilitiesByKey` (`data.ts:326-332`), `itemsByKey` (`data.ts:387-393`), and the
type chart (`data.ts:433`).

**Citation drift from the ticket.** The ticket cites `data.ts:187-236`. That
range now covers the tail of `learnsetMoveNames`, `megaDisplayName`, and only
the first part of the module-scope build (`data.ts:202-236`). The build now
extends further: `pokemonByKey` at `data.ts:242-259`, and the
`movesByKey`/`abilitiesByKey`/`itemsByKey`/`typeChart` exports at
`data.ts:306-433`. The ticket's claim still holds; the full build spans
`data.ts:202-259` and `data.ts:306-433` at the current lines.

**The build runs at process start for every SSR path.** The ticket cites
`api/chat.ts:6` for the import chain. That line has drifted: line 6 imports
chat limit helpers, and the advisor-tools import now sits at
`src/routes/api/chat.ts:19` (`createAdvisorServerTools`), with the advisor
prompt import at `src/routes/api/chat.ts:20`. The route file is imported by the
generated route tree (`src/routeTree.gen.ts:13`), so the module-scope build
executes at process start — for every SSR request path, not just chat. The
ticket's claim holds; only the line number moved.

**Every dataset consumer is synchronous.** About 25 modules import `data.ts`
exports. The big maps are read synchronously inside handler code:
`getTypeMultiplier` indexes `typeChart` directly (`src/lib/teams/advisor-tools/type-matchups.ts:32-37`),
`candidates-scoring.ts` reads `movesByKey` (`src/lib/teams/advisor-tools/candidates-scoring.ts:33,47`),
`candidates.ts` iterates `Object.entries(pokemonByKey)` (`src/lib/teams/advisor-tools/candidates.ts:148,300,304`),
and `buildRoleCandidateSets` reads `abilitiesByKey` (`src/lib/teams/advisor-tools/role-request-sets.ts:23-46`).
`normalization.ts` also builds indexes from the maps at module scope —
`moveIndex`, `abilityIndex`, and `itemIndex` (`src/lib/teams/advisor-tools/normalization.ts:86-88`)
and `speciesIndex` (`normalization.ts:126-159`) — and `resolveSpecies` is a
synchronous function over that index (`normalization.ts:161`). Tests import the
maps synchronously too (`src/lib/teams/advisor-tools/package-data.test.ts:4-12`,
`repairs-reference.test.ts:7`, `legality-analysis.test.ts:3`).

**The provenance contract.** `docs/ai-advisor-tools.md:42` states the reference
data "is built from the registered `@pkmn/dex` Champions mod ... rather than
static JSON files", and that species resolution is synchronous and
package-only (`docs/ai-advisor-tools.md:19,42`). The advisor-changes skill
records this ticket: "the dataset builds at import time ... Do not add
import-time work; prefer lazy init" (`.agents/skills/vgclaw-advisor-changes/SKILL.md:23`).

## Required end state

Each item mirrors the ticket's Resolution or Verification section.

1. **No import-time build.** The module-scope dataset build moves out of module
   scope into a lazy memoized singleton that builds once on first access and
   caches the result (ticket Resolution, first variant). Importing any advisor
   module — including through the chat route and the generated route tree —
   performs no dex scan. The module-scope indexes in `normalization.ts:86-88`
   and `normalization.ts:126-159` become lazy in the same change; otherwise the
   boot cost just moves to their import (ticket Problem).
2. **Cold start serves without the build.** The first non-chat SSR request
   completes without running the dataset build; the build first runs on the
   first advisor tool access (ticket Verification).
3. **Tool output is unchanged.** The change alters when the dataset builds, not
   what the tools return. Every tool result, suggestion payload, and the
   runtime provenance from the `@pkmn/*` mod stay as documented
   (`docs/ai-advisor-tools.md:42`).

**Decision settled (grounded):** the spec commits to the lazy memoized
singleton variant, not the vendored-JSON variant. Grounding: every dataset
consumer is synchronous (see Current behavior), so the ticket's literal
`await getDataset()` shape would force an async refactor across about 25
modules and would break the documented contract that species lookups stay
synchronous (`docs/ai-advisor-tools.md:19,42`). The vendored-JSON variant
conflicts with the documented provenance — data built from the registered mod,
"rather than static JSON files" (`docs/ai-advisor-tools.md:42`) — and would
require a contract-doc change in the same commit
(`.agents/skills/vgclaw-advisor-changes/SKILL.md:8,15`). A synchronous
first-access build satisfies the ticket's verification goal without either
downside.

**Decision needed (developer review):** the ticket writes the first variant as
`await getDataset()`, which implies async access. This spec instead commits to a
synchronous lazy build with the same memoization. Confirm that reading at
review, or approve the full async refactor as its own ticket. The exact export
shape (getter functions, a lazily-initialized module state, or another form) is
left to planning.

## Constraints

- **Advisor tool contract.** `docs/ai-advisor-tools.md` governs the tools.
  `@pkmn/*` stays authoritative; PokeAPI stays a bounded fallback for
  `move`/`ability`/`item` gaps only (`docs/ai-advisor-tools.md:42,49`). Species
  resolution stays synchronous and package-only (`docs/ai-advisor-tools.md:19,42`).
- **Timing only.** VG-036 moves when the dataset builds, not what the tools
  return. No tool schema, result shape, suggestion payload, or prompt change is
  in scope.
- **Resolver semantics.** The bounded PokeAPI resolution keeps its memoized
  failures and deadline behavior (`src/lib/teams/advisor-tools/resolution-bounds.ts:42`;
  VG-014, VG-020). Lazy dataset init must not re-run, reset, or race that
  memoization.
- **No new import-time work.** The advisor-changes skill forbids adding
  module-scope dataset work and prefers lazy init
  (`.agents/skills/vgclaw-advisor-changes/SKILL.md:23`).
- **One ticket, one problem.** Do not fold in VG-005's client-bundle work or
  VG-042's chat code-splitting. The VG-005 spec assigns the server-side dataset
  to VG-036 (`docs/specs/VG-005-pkmn-dex-client-bundle.md:62-67,93-95`).

## Verification

The checks that prove the end state, mirroring the ticket's criteria:

- **Manual boot-time check (ticket Verification).** Record a baseline first:
  run `pnpm dev` (it needs a container runtime and the Aspire-pinned preview,
  and serves Vite on port 5173), then immediately after the server is ready run
  `time curl -s -o /dev/null http://localhost:5173/teams` and record the time.
  Apply the change, restart, and repeat. The first non-chat request must no
  longer include the dataset build. To observe the build directly, temporarily
  log the duration at the build's new entry point and confirm the log first
  appears on a chat request that calls a tool, not at process start.
- **Focused suites prove tool behavior is unchanged.** These suites import the
  dataset maps directly and must pass unchanged after the build moves:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/package-data.test.ts src/lib/teams/advisor-tools/repairs-reference.test.ts src/lib/teams/advisor-tools/legality-analysis.test.ts
  ```

  The `--tsconfig` flag is mandatory: tsx skips the solution-style root
  `tsconfig.json`, and JSX suites then fail with "React is not defined".
- **Lint and format.** Run `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>` on every touched file.
- **Full suite.** Run `pnpm test` before claiming a general pass; targeted runs
  alone prove nothing beyond their files (`docs/ai-advisor-tools.md:54,63`).
