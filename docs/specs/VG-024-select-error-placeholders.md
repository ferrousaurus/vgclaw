---
kind: spec
ticket: VG-024
verified: 2026-12-21
---

# Replace raw Error text in select placeholders with friendly copy

**Purpose:** state what must be true so a failed PokeAPI-backed select shows friendly copy and
offers an explicit retry. **Reader:** the developer reviewing this spec, and the session that
plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Error state pastes the raw Error object.** Four selects render
  `placeholder={`Error: ${error}`}` when their query fails:
  `src/components/PokemonAbilitySelect.tsx:57-61`, `src/components/PokemonMoveSelect.tsx:62-66`,
  `src/components/HeldItemSelect.tsx:53-58`, `src/components/PokemonSelect.tsx:20-22`. The ticket
  cited lines 53, 58, 52, and 21; the ability, move, and item blocks have drifted to the current
  lines above, and `PokemonSelect.tsx:21` still matches.
- **Pending state is already friendly.** The same selects show `placeholder="Loading..."` while
  pending (`PokemonAbilitySelect.tsx:53-55`, `PokemonMoveSelect.tsx:58-60`,
  `HeldItemSelect.tsx:60-62`, `PokemonSelect.tsx:16-18`).
- **Retry affordance: none in the component.** A failed select renders an empty dropdown with no
  refetch trigger (`PokemonAbilitySelect.tsx:59`, `PokemonMoveSelect.tsx:64`,
  `HeldItemSelect.tsx:56`, `PokemonSelect.tsx:21`).
- **Retry config: none per query.** The app `QueryClient` sets only `staleTime: 30_000`
  (`src/router.tsx:10-19`), and the generated PokeAPI options set no retry
  (`src/clients/pokeapi/@tanstack/react-query.gen.ts`). Grounded correction to the ticket's
  wording: TanStack's default retry (3 attempts) still runs before `isError`, and with the default
  `refetchOnWindowFocus`, a window refocus also refetches a failed query. What is missing is any
  explicit, user-visible recovery path in the UI.
- **HeldItemSelect fans out to three queries.** It runs holdable, holdable-active, and mega-stones
  queries (`src/components/HeldItemSelect.tsx:35-48`) and shows the error state when any of them
  fails, picking the first available error (53-58).
- **Selected value survives the error state.** The error and pending branches keep the selected
  option in `data` (`withSelectedAbility` at `PokemonAbilitySelect.tsx:27-32` used at 59;
  same pattern in the move, item, and species selects).
- **Permanent failures are real.** For punctuation-named species the PokeAPI lookup 404s — VG-003
  (status `accepted`) documents this and fixes the slug derivation
  (`docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md`). Until that fix ships in the deployed
  client, these selects show the error placeholder permanently.

## Required end state

- **Friendly fixed copy on failure.** A failed select shows a fixed, user-facing message (ticket
  Resolution suggests "Couldn't load options — tap to retry") instead of the stringified Error,
  in all four components. This mirrors the ticket Resolution's first sentence.
- **Failure is interactive.** Activating a failed select refetches its failed query. For
  HeldItemSelect, the retry refetches all three underlying queries
  (`HeldItemSelect.tsx:35-48`). This mirrors the ticket Resolution's second sentence.
- **Recovery works end to end.** With the request blocked, the friendly message shows; after a
  retry with the request unblocked, the options load (ticket Verification bullet).

## Constraints

- **Keep the selected-value fallback.** The pending and error branches currently preserve the
  selected option (cited above); the retry UI must not drop that behavior.
- **Species id funnel.** The `pokemon` prop is a canonical roster id and the PokeAPI id comes from
  `getPokemonApiId` (`PokemonAbilitySelect.tsx:36`, `PokemonMoveSelect.tsx:41`); VG-003 governs
  that derivation and is out of scope here.
- **Cover all four components.** Ability, move, held-item, and species selects all change; a
  shared approach is welcome, but the four cited sites are the ticket's scope.
- **Unit-testable surfaces exist.** Three of the four components already have suites that seed
  query data and mock a failing client (`src/components/PokemonAbilitySelect.test.tsx`,
  `src/components/PokemonMoveSelect.test.tsx`, `src/components/HeldItemSelect.test.tsx`).
  `PokemonSelect` has no suite.
- **Emerald UI bounds.** Follow `docs/ui-elements.md` for copy and control behavior; the selects
  already use the themed input/dropdown classes (`src/styles/themes.css:537-579`), and this ticket
  changes placeholder copy and interaction, not geometry or colors.

## Verification

- **Focused suites.** Extend the error-state assertions in the three existing suites and add a
  suite for `PokemonSelect` if the plan includes one; run in the required form (the `--tsconfig`
  flag is mandatory):
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/PokemonAbilitySelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/HeldItemSelect.test.tsx`
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
- **Manual runtime check** (mirrors the ticket Verification bullet): block the PokeAPI requests in
  devtools, open a slot's move select, and confirm the friendly message shows and activating the
  select retries; unblock, retry, and confirm the options load.
