---
ticket: VG-037
title: "Stop focus-refetch storms for static reference data"
---

## Goal

PokeAPI reference queries carry `staleTime: Infinity` and
`refetchOnWindowFocus: false`, and `accountStatusOptions` carries
`refetchOnWindowFocus: false` — while the global `staleTime: 30_000` default
and the user-generated-content queries keep their current behavior. The theme
query already complies and needs no change.

## Current behavior

`src/router.tsx:16` sets `staleTime: 30_000` on the single `QueryClient`
(`router.tsx:10-19`) and sets no `refetchOnWindowFocus` override, so every
query refetches on window focus once data is older than 30 seconds. The
comment at `router.tsx:13-15` records the intent: the 30-second staleTime
prevents a repeat read of server-rendered data after hydration, and
"freshness after mutations comes from explicit invalidations."

The reference queries that inherit that default re-issue their requests
through the server bridge on every focus after 30 seconds (verified
2026-12-21):

- `pokedexRetrieveOptions({ path: { id: "champions" } })` at
  `src/components/PokemonSelect.tsx:1,12` and
  `src/components/teams/SpeciesSpriteSelect.tsx:1,38`; generated options at
  `src/clients/pokeapi/@tanstack/react-query.gen.ts:2742`.
- `pokemonRetrieveOptions(...)` at `src/components/PokemonMoveSelect.tsx:1,41`
  and `src/components/PokemonAbilitySelect.tsx:1,36`; generated options at
  `react-query.gen.ts:2814`.
- Held-item attribute and category queries at `src/components/HeldItemSelect.tsx:36,41,46`
  (`itemAttributeRetrieveOptions({ path: { id: "holdable" } })`,
  `("holdable-active")`, and `itemCategoryRetrieveOptions({ path: { id:
  "mega-stones" } })`).

The ticket cited `accountStatusOptions` at `src/lib/queries.ts:8-14`; that
has drifted. It now sits at `queries.ts:14-21` and calls `getAccountStatus()`
with `retry: 1`.

Drift already resolved: the ticket's Resolution names the theme query as a
target, but `src/components/utils/ThemeProvider.tsx:192-207` already sets
`staleTime: 5 * 60 * 1000` and `refetchOnWindowFocus: false` for it
(`ThemeProvider.tsx:203-205`). The remaining work is the reference queries
and `accountStatusOptions`.

The data is safe to freeze client-side because PokeAPI freshness is governed
by Redis TTLs on the server: `POKEAPI_EXPIRY_TIME=604800` (7 days)
(`.env.schema:16-18`).

## Implementation steps

Run each step in the ticket's worktree. Every change is an options literal at
a call site; no data, routes, or fetch logic change.

1. **Freeze the reference queries at their call sites.** At each generated-
   options spread site, extend the spread with
   `staleTime: Infinity, refetchOnWindowFocus: false`:

   - `src/components/PokemonSelect.tsx:12` — `pokedexRetrieveOptions`
     (champions pokedex);
   - `src/components/teams/SpeciesSpriteSelect.tsx:38` — same query;
   - `src/components/PokemonMoveSelect.tsx:41` — `pokemonRetrieveOptions`;
   - `src/components/PokemonAbilitySelect.tsx:36` — same query;
   - `src/components/HeldItemSelect.tsx:36,41,46` — the holdable and
     mega-stones queries.

   Why at the call sites: the options functions are generated
   (`react-query.gen.ts:2742,2814`) and off-limits, so the constraint names
   the `useQuery({ ...options, staleTime: ..., refetchOnWindowFocus: false })`
   spread pattern as the configuration point.

2. **Silence focus refetch for account status.** `src/lib/queries.ts:15-21`:
   add `refetchOnWindowFocus: false` to `accountStatusOptions`. Decision:
   `staleTime` stays on the 30-second global default for this query — the
   ticket's Resolution asks only for the focus flag here, and its freshness
   still comes from the explicit invalidations on sign-in and approval
   (`router.tsx:15`). Check: the file's other options functions
   (`queries.ts:63-95`: teams list, team detail, team chats, chat detail) are
   untouched.

3. **Leave the theme query and global default alone.** No edit to
   `src/components/utils/ThemeProvider.tsx` (already compliant at
   `:203-205`) or to `src/router.tsx:16` (the 30-second default protects
   hydration; the change is per-query, not global). Why stated: the ticket's
   Resolution lists the theme query, and an executor reading only the ticket
   would re-edit compliant code.

4. **Assert the policy where tests can see it.** Extend
   `src/components/HeldItemSelect.test.tsx` to assert, through its rendered
   `QueryClient` cache (for example
   `client.getQueryCache().find({ queryKey: itemAttributeRetrieveOptions({
   path: { id: "holdable" } }).queryKey })?.options`), that a reference
   query's resolved options carry `staleTime: Infinity` and
   `refetchOnWindowFocus: false`. Why: rendering tests do not observe cache
   policy, and the option objects are exactly what changed. If the `Query`
   object does not expose the merged options as expected, assert through the
   equivalent cache surface available and note the mechanism used. The other
   three suites keep their current `staleTime: Infinity` test-client
   overrides (`HeldItemSelect.test.tsx:26` and equivalents) — those are test
   plumbing, not the fix.

## Verification

- Focused suites — the `--tsconfig` flag is mandatory:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json \
    src/components/HeldItemSelect.test.tsx \
    src/components/PokemonMoveSelect.test.tsx \
    src/components/PokemonAbilitySelect.test.tsx \
    src/components/teams/PartySlotCard.test.tsx
  ```

- `pnpm lint` — source files changed.
- `pnpm exec oxfmt <changed files>` — on every touched file.
- Manual storm check. Run `pnpm dev`. Open a team editor, wait 60 seconds,
  then focus and unfocus the tab several times with the browser network tab
  open: no new requests for PokeAPI reference data and none for account
  status. Then change something that triggers an explicit invalidation (for
  example, saving a team) and confirm data still refreshes where it should.

## Rollback and risks

- **Revert path.** One worktree branch, one commit is enough — the change is
  eight option literals across six files. Reverting restores the focus
  refetch storms and nothing else.
- **Freezing too much.** If the flags land on a user-generated-content query
  by mistake, teams and chats stop refreshing across sessions. The containment
  is step 2's check: `queries.ts:63-95` and `router.tsx:16` stay untouched.
- **Frozen data that later becomes writable.** `staleTime: Infinity` is safe
  only while PokeAPI reference data stays read-only from the client's point
  of view (server freshness governed by `POKEAPI_EXPIRY_TIME`,
  `.env.schema:16-18`). If a future ticket makes this data user-editable, the
  flags must be revisited.
- **Follow-up tickets to file (not folded in):** none — the spec's scope is
  complete with these eight call sites; the theme query needs nothing.

## Completion log

**Date:** 2026-12-21
**Worktree:** `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-037-reference-data-stale-time`
**Branch:** `VG-037-reference-data-stale-time`

### What changed

- Added `staleTime: Infinity` and `refetchOnWindowFocus: false` at the seven
  generated-options spread sites:
  - `src/components/PokemonSelect.tsx` — champions pokedex query;
  - `src/components/teams/SpeciesSpriteSelect.tsx` — same pokedex query;
  - `src/components/PokemonMoveSelect.tsx` — pokemon query;
  - `src/components/PokemonAbilitySelect.tsx` — same pokemon query;
  - `src/components/HeldItemSelect.tsx` — the `holdable`, `holdable-active`,
    and `mega-stones` queries.
- Added `refetchOnWindowFocus: false` to `accountStatusOptions` in
  `src/lib/queries.ts`. Its `staleTime` stays on the 30-second global default.
- Left `src/router.tsx`, `src/components/utils/ThemeProvider.tsx`, and the
  user-generated-content options in `src/lib/queries.ts` untouched.
- Extended `src/components/HeldItemSelect.test.tsx` with a test that renders
  `HeldItemSelect` against a client with the production 30-second `staleTime`
  default. The test checks that the three reference queries in the rendered
  query cache carry `staleTime: Infinity` and `refetchOnWindowFocus: false`.
  The assertion reads `client.getQueryCache().find({ queryKey })?.options`
  after rendering, so no alternative cache surface was needed.
- Copied the plan and spec into the worktree and set the ticket to
  `in-progress`, then to `completed` after the automated checks passed.

### Deviations

None. Every Current behavior citation matched the worktree code at execution
time.

### Verification

| Command | Exit status | Result |
| --- | --- | --- |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/HeldItemSelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/PokemonAbilitySelect.test.tsx src/components/teams/PartySlotCard.test.tsx` | 0 | 32 tests passed, 0 failed. |
| `pnpm lint` | 0 | oxlint and react-doctor reported no issues. |
| `pnpm exec oxfmt src/components/PokemonSelect.tsx src/components/teams/SpeciesSpriteSelect.tsx src/components/PokemonMoveSelect.tsx src/components/PokemonAbilitySelect.tsx src/components/HeldItemSelect.tsx src/lib/queries.ts src/components/HeldItemSelect.test.tsx` | 0 | 7 files formatted. |

The manual storm check (`pnpm dev`, wait 60 seconds, then focus and unfocus the
tab) was not run. It needs a container runtime, Discord OAuth credentials, a
signed-in browser session, and manual tab-focus observation. Those are not
available inside this agent worktree.
