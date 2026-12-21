---
id: VG-003
name: "Fix PokeAPI species-slug mismatch for punctuation-named Pokémon"
description: "Non-regional species are looked up on PokeAPI by their @pkmn dex id, which strips punctuation. Mr. Mime, Ho-Oh, Nidoran♀/♂, Type: Null, the Jangmo-o line, and Zygarde-10% all 404, permanently breaking their Move and Ability dropdowns."
category: functionality
severity: high
priority: 9
urgency: 9
effort: S
status: completed
files:
  - src/lib/teams/champions-species.ts:21-29
  - src/components/PokemonMoveSelect.tsx:37
  - src/components/PokemonAbilitySelect.tsx:32
related: [VG-024, VG-021]
dependencies: []
---

## Problem

`getPokemonApiId` only rewrites ids for regional forms; every other species returns its raw dex id. Dex ids drop punctuation, but PokeAPI slugs keep it. Live-verified against pokeapi.co: `mrmime`, `nidoranf`, `hooh`, and `zygarde10` all return 404; `mr-mime`, `nidoran-f`, `ho-oh`, and `zygarde-10` return 200. The move/ability selects for these species therefore permanently show an error placeholder.

Note: Flabébé is _not_ affected — @pkmn stores names in NFD-decomposed form, so the slug derivation happens to yield the correct `flabebe`. The bug class is broader than the accent case, not narrower.

## Evidence

- `src/lib/teams/champions-species.ts:21-29` — before the fix, `getPokemonApiId` returned non-regional dex ids unchanged; it now derives the slug from the dex species name for every species.
- Live API check (Dec 2026): `/api/v2/pokemon/{mrmime,nidoranf,hooh,zygarde10}` → 404; hyphenated slugs → 200.
- No test covers `champions-species.ts`.

## Resolution

Both selects call `getPokemonApiId` with the slot's species id (src/components/PokemonMoveSelect.tsx:37, src/components/PokemonAbilitySelect.tsx:32), and a slot id must stay a canonical roster id — lowercase alphanumeric, no hyphens (src/lib/teams/identifiers.ts:22-24), enforced on every roster write (src/lib/teams/roster.ts:73-95) and restored from names when a saved team loads (src/lib/teams/stored-roster.ts:71-102). The option value therefore cannot become the PokeAPI slug. Fix the funnel instead: derive the API id from the dex species name for every species, not only regional forms — lowercase, strip punctuation, hyphenate spaces, which is the derivation at src/lib/teams/champions-species.ts:23-26. From the dex names it yields `mr-mime`, `nidoran-f`, `nidoran-m`, `ho-oh`, `zygarde-10`, `type-null`, and `jangmo-o`. Keep the Tauros `breed` suffix special case for Paldean forms, which are not pokedex base entries.

## Verification

- Add a regression test enumerating punctuation-named species (Mr. Mime, Ho-Oh, Nidoran♀/♂, Type: Null, Jangmo-o line, Zygarde-10%) asserting the derived slug matches PokeAPI.
- Manually open the move select for Nidoran♀ and confirm options load.
