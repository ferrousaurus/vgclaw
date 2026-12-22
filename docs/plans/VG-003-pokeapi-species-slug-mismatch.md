---
ticket: VG-003
title: "Fix PokeAPI species-slug mismatch for punctuation-named Pokémon"
---

## Goal

`getPokemonApiId` derives the PokeAPI slug from the dex species name for
every species — not only regional forms — so the move and ability selects for
punctuation-named species load instead of 404ing. Option values and both
select components do not change. Mirrors the approved spec
`docs/specs/VG-003-pokeapi-species-slug-mismatch.md` and the ticket's
verification at `docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:35-37`.

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-003-pokeapi-species-slug-mismatch.md`: `getPokemonApiId`
returns non-regional dex ids unchanged (`src/lib/teams/champions-species.ts:23`),
so `mrmime`, `nidoranf`, `hooh`, and `zygarde10` reach PokeAPI and 404; the
derivation at `src/lib/teams/champions-species.ts:25-28` already yields the
correct slugs from dex names (verified by `Dex.forGen(9)` lookups, including
"Nidoran-F" → `nidoran-f`); both selects call the funnel with the slot id
(`src/components/PokemonMoveSelect.tsx:37`,
`src/components/PokemonAbilitySelect.tsx:32`), which must stay a canonical
roster id — lowercase alphanumeric, no hyphens (`src/lib/teams/identifiers.ts:22-24`,
enforced by `src/lib/teams/roster.ts:73-95`).

## Implementation steps

1. **Derive for every species.** In `getPokemonApiId`
   (`src/lib/teams/champions-species.ts:21-31`), replace the early return
   of the raw id for non-regional species: resolve the species, apply the
   existing derivation at :25-28 (lowercase, strip punctuation, hyphenate
   spaces) to `species.name`, and return that slug. Regional forms follow
   the same path they do today.
2. **Keep the Tauros breed case.** The `breed` suffix for Paldean Tauros
   forms stays exactly as at `src/lib/teams/champions-species.ts:29-30`.
3. **Touch nothing else.** `getChampionsSpeciesOptions` and both select
   components are unchanged — option values must stay dex ids because slot
   ids must remain canonical roster ids
   (`src/lib/teams/roster.ts:73-95`). Saved teams are unaffected
   (`src/lib/teams/stored-roster.ts:71-102` normalizes to the same ids).
4. **Add the regression test.** A new `src/lib/teams/champions-species.test.ts`
   enumerates the affected species by dex id and asserts the derived slug:
   `mrmime` → `mr-mime`, `nidoranf` → `nidoran-f`, `nidoranm` →
   `nidoran-m`, `hooh` → `ho-oh`, `zygarde10` → `zygarde-10`, `typenull` →
   `type-null`, `jangmoo` → `jangmo-o`, `hakamoo` → `hakamo-o`, `kommoo` →
   `kommo-o`. Include controls: `pikachu` → `pikachu`, `flabebe` →
   `flabebe`, and a Paldean Tauros form keeping its `breed` suffix.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/champions-species.test.ts src/components/PokemonMoveSelect.test.tsx src/components/PokemonAbilitySelect.test.tsx src/lib/pokeapi/bridge.test.ts`
  — the `--tsconfig` flag is mandatory.
- `pnpm lint` — source changed.
- `pnpm exec oxfmt <changed files>`.
- Manual check, run by the developer (needs a running app; recorded as
  pending in the completion log): open the move select for Nidoran♀ and
  confirm options load.

## Rollback and risks

- **Revert** is restoring `src/lib/teams/champions-species.ts` and deleting
  the test. One function changes; no schema, no migrations, no UI code.
- **Risk: an exotic name whose derived slug differs from its PokeAPI slug.**
  The test enumerates the known class; any new mismatch discovered becomes a
  new `grooming` ticket with the species added to the test.
- **Follow-ups:** VG-024 (friendly placeholder copy for failed selects)
  runs after this ticket; VG-021 fixes the same slug class on the advisor's
  fallback path.

## Completion log

Date: 2026-12-21. Executed in the `VG-003-pokeapi-species-slug-mismatch`
worktree.

### What changed

- `src/lib/teams/champions-species.ts`: `getPokemonApiId` now derives the
  PokeAPI slug from `species.name` for every species, using the existing
  lowercase, strip-punctuation, hyphenate-spaces rule. The early return for
  non-regional species is gone. The Paldean Tauros `breed` suffix rule is
  unchanged. `getChampionsSpeciesOptions`, both select components, and all
  roster identifier code are untouched.
- `src/lib/teams/champions-species.test.ts`: new regression test. It checks
  the nine punctuation-named dex ids (Mr. Mime, Nidoran-F, Nidoran-M, Ho-Oh,
  Zygarde-10%, Type: Null, Jangmo-o, Hakamo-o, Kommo-o), the plain controls
  `pikachu` and `flabebe`, and the Paldean Tauros breed suffix
  (`taurospaldeacombat` → `tauros-paldea-combat-breed`).
- `docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md`: status moved from
  `defined` to `in-progress`, then to `completed`. Line references to
  `champions-species.ts` were refreshed after the two removed lines shifted
  the function to lines 21-29 and the derivation to lines 23-26.

### Deviations

None in behavior or scope. No exception table was added. All dex names in
the known class derive the expected PokeAPI slug.

### Verification evidence

All commands ran in the worktree directory.

| Command                                                                                                                                                                                                           | Exit status                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `pnpm install`                                                                                                                                                                                                    | 0                             |
| `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/champions-species.test.ts src/components/PokemonMoveSelect.test.tsx src/components/PokemonAbilitySelect.test.tsx src/lib/pokeapi/bridge.test.ts` | 0 (19 tests passed, 0 failed) |
| `pnpm lint`                                                                                                                                                                                                       | 0                             |
| `pnpm exec oxfmt src/lib/teams/champions-species.ts src/lib/teams/champions-species.test.ts`                                                                                                                      | 0                             |

### Pending manual check

Not run by this lane. The developer should open the move select for
Nidoran♀ in a running app and confirm the options load. This needs the
Aspire stack or `pnpm vite:dev` (see `AGENTS.md`).
