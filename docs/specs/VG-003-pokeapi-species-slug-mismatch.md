---
kind: spec
ticket: VG-003
verified: 2026-12-21
---

# Fix the PokeAPI species-slug mismatch for punctuation-named Pokémon

**Purpose:** define what VG-003 changes in the species-to-PokeAPI funnel and
the constraints the change must respect, for review before the plan is
written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-003's plan and executes it. **Verified:** 2026-12-21.

## Current behavior

- **Options carry the dex id as their value.** `getChampionsSpeciesOptions`
  maps each pokedex entry (plus its Champions regional forms) to `{ label:
  name, value: id, baseSpecies }` — the value is the @pkmn dex id, which
  strips punctuation (`src/lib/teams/champions-species.ts:5-19`, mapping at
  :13-17).
- **The funnel returns non-regional ids unchanged.** `getPokemonApiId`
  rewrites only regional forms; every other species returns its raw dex id
  (`if (!isChampionsRegionalForm(species)) return id;` at
  `src/lib/teams/champions-species.ts:23`).
- **Both selects call the funnel with the slot id.** `pokemon={slot.id}`
  (`src/components/teams/PartySlotCard.tsx:575` and :697) reaches
  `getPokemonApiId` at `src/components/PokemonMoveSelect.tsx:37` and
  `src/components/PokemonAbilitySelect.tsx:32`. The selects never see option
  values.
- **Slot ids are canonical roster ids.** Lowercase alphanumeric, no hyphens
  (`src/lib/teams/identifiers.ts:22-24`); the roster schema rejects anything
  else on every write (`src/lib/teams/roster.ts:73-95`), and saved values are
  normalized back to dex ids on load (`src/lib/teams/stored-roster.ts:71-102`).
- **Dex names yield the true slugs.** @pkmn names the affected species
  "Mr. Mime", "Nidoran-F", "Nidoran-M", "Ho-Oh", "Zygarde-10%", "Type: Null",
  and "Jangmo-o" (Dex.forGen(9) lookups run 2026-12-21). The derivation at
  `src/lib/teams/champions-species.ts:25-28` — lowercase, strip punctuation,
  hyphenate spaces — turns each name into its correct PokeAPI slug: `mr-mime`,
  `nidoran-f`, `nidoran-m`, `ho-oh`, `zygarde-10`, `type-null`, `jangmo-o`.
- **PokeAPI confirms the mismatch.** `mrmime`, `nidoranf`, `hooh`, and
  `zygarde10` return 404; the hyphenated slugs return 200 (live check,
  Dec 2026, `docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:28`). The move
  and ability selects for these species therefore permanently show an error
  placeholder.

## Required end state

Mirrors the repaired Resolution
(`docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:31-33`, repaired
2026-12-21):

- **Derive the API id for every species.** `getPokemonApiId` derives the API
  id from the dex species name for all species — the derivation already at
  `src/lib/teams/champions-species.ts:25-28` — instead of returning
  non-regional ids unchanged.
- **The Tauros breed case stays.** Paldean Tauros forms keep the `breed`
  suffix special case (`src/lib/teams/champions-species.ts:29-30`); they are
  not pokedex base entries.
- **Option values do not change.** They stay dex ids, because slot ids must
  remain canonical roster ids (`src/lib/teams/roster.ts:73-95`). The fix lands
  entirely inside the funnel.
- **The 404s disappear.** The move and ability selects for every
  punctuation-named species load.

## Constraints

- **One function changes.** `getPokemonApiId` at
  `src/lib/teams/champions-species.ts:21-31`. The options builder and both
  selects are unchanged; their citations in the ticket are the funnel's
  evidence, not edit sites.
- **Saved teams keep working.** Slot ids were and stay dex ids; nothing
  persisted changes (`src/lib/teams/stored-roster.ts:71-102` normalizes to the
  same ids).
- **Flabébé stays correct.** @pkmn stores it in NFD-decomposed form; the
  derivation strips the combining marks and yields `flabebe`, which PokeAPI
  accepts (`docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:23`).
- **Related, not blocking.** VG-024 (friendly copy for failed selects) runs
  after this ticket, so the permanent 404s disappear before the placeholder
  copy is written. VG-021 fixes the same slug class on the advisor's fallback
  path, where the model supplies display names like "Nidoran♀" that need an
  exception table (`docs/tickets/accepted/21-normalization-slug-exceptions.md:20`).

## Verification

Mirrors `docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:35-37` and
`docs/specs/00-priority-9-plus.md` §8:

- **Regression test.** A new test enumerates the punctuation-named species
  (Mr. Mime, Ho-Oh, Nidoran♀/♂, Type: Null, the Jangmo-o line, Zygarde-10%)
  and asserts `getPokemonApiId` of each dex id yields the matching PokeAPI
  slug.
- **Existing suites.** `src/components/PokemonMoveSelect.test.tsx`,
  `src/components/PokemonAbilitySelect.test.tsx`, and
  `src/lib/pokeapi/bridge.test.ts`.
- **Manual check.** Open the move select for Nidoran♀ in a running app;
  options load (needs the Aspire stack or `pnpm vite:dev` per `AGENTS.md`).
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
