---
kind: spec
ticket: VG-013
verified: 2026-12-21
---

# Stop isSearchRequest from flipping exact lookups into searches

**Purpose:** review and plan the change that keeps `lookup_battle_data` an exact detail
lookup whenever a `query` is present, regardless of the filter fields sent alongside it.
**Reader:** the developer reviewing this spec, and the session that plans and executes
the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Mode decision:** `isSearchRequest` returns true when `query` is absent or when any
  of `types`, `category`, `learnsMove`, `ability`, or `limit` is present
  ([lookup-battle.ts:43-52](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-battle.ts#L43-L52)).
  `lookupBattleData` dispatches on it
  ([lookup-battle.ts:244-246](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-battle.ts#L244-L246)).
- **Citation drift:** the ticket cites `src/lib/teams/advisor-tools/lookup.ts:49-66`.
  That file is now an 8-line re-export barrel
  ([lookup.ts:1-8](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup.ts#L1-L8));
  the logic moved to `lookup-battle.ts`.
- **Schema exposure:** the tool's `inputSchema` is a flat `strictObject` where `query`,
  `types`, `category`, `learnsMove`, `ability`, and `limit` are all optional with no
  per-mode restriction
  ([advisor-tool-definitions.ts:96-134](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/advisor-tool-definitions.ts#L96-L134)).
- **The flip in practice:** `lookup_battle_data({ query: "Sacred Fire", limit: 5 })`
  routes to `runSearchBattleData`
  ([lookup-search.ts:270-310](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L270-L310)),
  which slices results to `limit` (default 10, capped at 20)
  ([lookup-search.ts:216](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L216),
  [239](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L239)),
  and returns `status: "search_results"` with a `truncated` flag
  ([lookup-search.ts:241-266](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L241-L266)).
  The exact path would instead return `status: "found"` with the full entry detail
  ([lookup-battle.ts:180-194](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-battle.ts#L180-L194)).
- **Contract framing:** the tool description promises exact lookups and a separate
  bounded search
  ([advisor-tool-definitions.ts:91-95](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/advisor-tool-definitions.ts#L91-L95)),
  and the output schema already carries an optional `mode` field with `"lookup"` and
  `"search"` variants
  ([advisor-tool-definitions.ts:71](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/advisor-tool-definitions.ts#L71)).
  Search mode sets `mode: "search"` today
  ([lookup-search.ts:242](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L242));
  the exact path sets no `mode`.
- **Doc drift (soft):** the architecture doc describes the lookup-versus-search split
  ([ai-advisor-tools.md:19](file:///Users/jordanrust/source/ferrousaurus/vgclaw/docs/ai-advisor-tools.md#L19))
  but does not mention that filter fields flip the mode.

## Required end state

- **Search only without a query:** `lookupBattleData` routes to search mode only when
  `query === undefined` (mirrors the ticket's Resolution section).
- **Filters cannot flip the mode:** with a `query` present, filter fields
  (`types`, `category`, `learnsMove`, `ability`, `limit`) are rejected or ignored — the
  result is the full detail lookup, never a truncated search summary (mirrors the
  ticket's Resolution and Verification sections). The ticket leaves "reject or ignore"
  open; settle it at spec review.
- **Mode is echoed:** the output identifies the chosen mode. Search already sets
  `mode: "search"`; the exact path should set `mode: "lookup"` so the flip is visible in
  results (mirrors the ticket's Resolution, which notes the output already supports it).
- **Doc updated:** `docs/ai-advisor-tools.md` states the mode rule — an exact query
  stays an exact lookup — in the same commit as the code change (mirrors the ticket's
  Resolution; required by the `vgclaw-advisor-changes` skill).
- **Regression test:** `lookup_battle_data({ query: "Sacred Fire", limit: 5 })` returns
  the move detail, not a search summary (mirrors the ticket's Verification section).

## Constraints

- **One ticket, one problem:** change only the mode routing and the contract doc. Do
  not redesign search filtering; the search validators stay as they are
  ([lookup-search.ts:44-137](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L44-L137)).
- **True searches keep working:** when `query === undefined`, search mode behaves as
  today, including the `invalid_input` / `empty_search` guard
  ([lookup-search.ts:44-89](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L44-L89))
  and the filter-kind mismatches
  ([lookup-search.ts:91-137](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/lookup-search.ts#L91-L137)).
- **Schema shape holds:** keep the input schema fields as they are unless the chosen
  "reject or ignore" answer needs a description update in
  [advisor-tool-definitions.ts:96-134](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/advisor-tool-definitions.ts#L96-L134).
  The tool stays read-only.
- **Existing search coverage:** `repairs-reference.test.ts` already covers search-mode
  filters and limits
  ([repairs-reference.test.ts:135](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/repairs-reference.test.ts#L135));
  the change must keep those green.

## Verification

- **Focused suites:**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/repairs-reference.test.ts`
  plus the new or updated exact-lookup test file (the plan names it; for example a new
  `src/lib/teams/advisor-tools/lookup-battle.test.ts` asserting
  `{ query: "Sacred Fire", limit: 5 }` returns `status: "found"` with the move detail
  and `mode: "lookup"`).
- **Lint and format:** run `pnpm exec oxlint` and `pnpm exec oxfmt` on the changed
  files only.
- **Full suite:** `pnpm test` before claiming done.
- **Manual runtime check:** none required. Optionally drive an advisor chat that looks
  up a move with a `limit` present and confirm the reply contains the move detail.
