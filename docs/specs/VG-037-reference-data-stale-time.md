---
kind: spec
ticket: VG-037
verified: 2026-12-21
---

# Stop focus-refetch storms for static reference data

**Purpose:** this spec grounds ticket VG-037 so you can review where the
focus-refetch cost lives and what the end state must change. It covers TanStack
Query cache policy only; no data, routes, or fetch logic change.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** 2026-12-21.

## Current behavior

**Global default.** `src/router.tsx:16` sets `staleTime: 30_000` on the single
`QueryClient` (`router.tsx:10-19`). It sets no `refetchOnWindowFocus`
override, so every query refetches on window focus once data is older than
30 seconds. The comment at `router.tsx:13-15` states the intent: the 30-second
staleTime prevents a repeat read of server-rendered data after hydration, and
"freshness after mutations comes from explicit invalidations."

**Reference queries that inherit the default.** Each of these re-issues its
request through the server bridge on every focus after 30 seconds:

- `pokedexRetrieveOptions({ path: { id: "champions" } })`:
  `src/components/PokemonSelect.tsx:1,12`; `src/components/teams/SpeciesSpriteSelect.tsx:1,38`.
  The generated options live at
  `src/clients/pokeapi/@tanstack/react-query.gen.ts:2742`.
- `pokemonRetrieveOptions(...)`:
  `src/components/PokemonMoveSelect.tsx:1,41`; `src/components/PokemonAbilitySelect.tsx:1,36`.
  Generated options at `react-query.gen.ts:2814`.
- Held-item attribute and category queries:
  `itemAttributeRetrieveOptions({ path: { id: "holdable" } })` at
  `src/components/HeldItemSelect.tsx:36`, `("holdable-active")` at
  `HeldItemSelect.tsx:41`, and `itemCategoryRetrieveOptions({ path: { id:
  "mega-stones" } })` at `HeldItemSelect.tsx:46`.

The ticket cites `src/lib/queries.ts:8-14` for `accountStatusOptions`; that
citation has drifted. The function now sits at `src/lib/queries.ts:14-21` and
calls the `getAccountStatus()` server function with `retry: 1`
(`queries.ts:14-21`).

**Drift: the theme query is already done.** The ticket's Resolution names the
theme query as a target, but `ThemeProvider.tsx:192-207` already sets
`staleTime: 5 * 60 * 1000` and `refetchOnWindowFocus: false` for it
(`src/components/utils/ThemeProvider.tsx:203-205`). The remaining work is the
reference queries and `accountStatusOptions`.

**Why the data is safe to freeze.** Server-side freshness for PokeAPI data is
governed by Redis TTLs, not the client: `POKEAPI_EXPIRY_TIME=604800` (7 days)
(`.env.schema:16-18`).

## Required end state

Each item mirrors the ticket's Resolution or Verification section.

1. **Reference queries never go stale.** PokeAPI reference queries —
   `pokedexRetrieveOptions`, `pokemonRetrieveOptions`, and the held-item
   attribute/category queries — carry `staleTime: Infinity`
   (ticket Resolution, item 1).
2. **No focus refetch for reference data and account status.**
   `refetchOnWindowFocus: false` applies to those same reference queries and to
   `accountStatusOptions` (`src/lib/queries.ts:14-21`) (ticket Resolution,
   item 2). The theme query already complies (see Current behavior drift note).
3. **Explicit invalidations remain the freshness mechanism.** The existing
   invalidation paths keep working unchanged (ticket Resolution, item 2;
   `router.tsx:15`).
4. **Manual storm check passes.** Open the team editor, wait 60 seconds, and
   focus/unfocus the tab repeatedly: no network requests fire for reference
   data, and no account-status round trips occur (ticket Verification).

## Constraints

- **Do not change the global default.** Keep `staleTime: 30_000` at
  `router.tsx:16`. It protects hydration from a duplicate SSR read; the change
  is per-query, not global.
- **Do not silence focus refetch everywhere.** User-generated-content queries —
  teams list, team detail, chats — keep their focus refetch, because explicit
  invalidation alone does not refresh them for changes made elsewhere
  (`src/lib/queries.ts:63-95`).
- **Generated file is off-limits.** The PokeAPI options functions are generated
  (`react-query.gen.ts:2742,2814`). Configure the policy where they are called:
  the `useQuery({ ...options, staleTime: ..., refetchOnWindowFocus: false })`
  spread sites listed in Current behavior, and `accountStatusOptions` in
  `queries.ts:14-21`.
- **Keep test-client overrides.** Component tests already pin their own query
  clients with `staleTime: Infinity` (for example
  `src/components/HeldItemSelect.test.tsx:26`); those overrides are test
  plumbing, not the fix.

## Verification

- **Focused suites.** `pnpm exec tsx --test --tsconfig tsconfig.app.json
  src/components/HeldItemSelect.test.tsx
  src/components/PokemonMoveSelect.test.tsx
  src/components/PokemonAbilitySelect.test.tsx
  src/components/teams/PartySlotCard.test.tsx` (the `--tsconfig` flag is
  mandatory). If you add assertions, assert the query options themselves
  (`refetchOnWindowFocus` and `staleTime`), since rendering tests do not
  observe cache policy.
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>` on every touched file.
- **Manual check.** Run `pnpm dev`. Open a team editor, wait 60 seconds, then
  focus and unfocus the tab several times with the browser network tab open:
  confirm no new requests for PokeAPI reference data and none for account
  status. Then change something that triggers an explicit invalidation (for
  example, saving a team) and confirm data still refreshes where it should.
