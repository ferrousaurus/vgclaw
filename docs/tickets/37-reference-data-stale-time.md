---
id: VG-037
name: "Stop focus-refetch storms for static reference data"
description: "The global 30s staleTime with default refetchOnWindowFocus re-runs PokeAPI reference queries and the account-status query on every tab focus, costing server-fn round trips (and occasionally upstream fetches) for data that never changes."
category: performance
severity: medium
priority: 6
urgency: 6
effort: S
status: completed
files:
  - src/router.tsx:16
  - src/lib/queries.ts:8-14
  - src/components/PokemonMoveSelect.tsx:1
related: [VG-038, VG-039]
dependencies: []
---

## Problem

`staleTime: 30_000` is a sensible hydration default, but the PokeAPI reference queries (`pokedexRetrieveOptions`, `pokemonRetrieveOptions`, held-item attribute/category queries) inherit it with `refetchOnWindowFocus` at its default (true): every focus after 30 s re-issues the queries through the server-fn bridge. `accountStatusOptions` likewise re-runs a session lookup plus a fresh user-row read (2 DB queries) per focus.

## Resolution

1. Give PokeAPI reference queries `staleTime: Infinity` (they are static; Redis TTLs already govern server-side freshness).
2. Set `refetchOnWindowFocus: false` for reference data and `accountStatusOptions`/theme, relying on the existing explicit invalidations.

## Verification

- Open the team editor, wait 60 s, and focus/unfocus the tab repeatedly: confirm no network requests for reference data and no account-status round trips.
