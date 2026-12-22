---
ticket: VG-024
title: "Replace raw Error text in select placeholders with friendly copy"
---

## Goal

A failed PokeAPI-backed select shows a fixed, user-facing message instead of a
stringified Error, and activating the select retries its failed query — all
three underlying queries for the held-item select. After a retry with the
request unblocked, the options load. Selected values survive the error state.

## Current behavior

Verified 2026-12-21 against `docs/specs/VG-024-select-error-placeholders.md`;
every cited line matches the code today.

- **Error state pastes the raw Error object.** Four selects render
  `placeholder={`Error: ${error}`}` when their query fails:
  `src/components/PokemonAbilitySelect.tsx:57-61`,
  `src/components/PokemonMoveSelect.tsx:62-66`,
  `src/components/HeldItemSelect.tsx:53-58`, `src/components/PokemonSelect.tsx:20-22`.
- **Pending state is already friendly.** The same selects show
  `placeholder="Loading..."` while pending
  (`PokemonAbilitySelect.tsx:53-55`, `PokemonMoveSelect.tsx:58-60`,
  `HeldItemSelect.tsx:60-62`, `PokemonSelect.tsx:16-18`).
- **Retry affordance: none in the component.** A failed select renders an
  empty dropdown with no refetch trigger (`PokemonAbilitySelect.tsx:59`,
  `PokemonMoveSelect.tsx:64`, `HeldItemSelect.tsx:56`,
  `PokemonSelect.tsx:21`).
- **Retry config: none per query.** The app `QueryClient` sets only
  `staleTime: 30_000` (`src/router.tsx:10-19`), and the generated PokeAPI
  options set no retry (`src/clients/pokeapi/@tanstack/react-query.gen.ts` —
  no `retry` key exists there). TanStack's default retry (3 attempts) runs
  before `isError`, and a window refocus also refetches a failed query. What
  is missing is any explicit, user-visible recovery path in the UI.
- **HeldItemSelect fans out to three queries.** It runs holdable,
  holdable-active, and mega-stones queries
  (`src/components/HeldItemSelect.tsx:35-48`) and shows the error state when
  any of them fails, picking the first available error (53-58).
- **Selected value survives the error state.** The error and pending branches
  keep the selected option in `data` (`withSelectedAbility` at
  `PokemonAbilitySelect.tsx:27-32` used at 59; same pattern in the move and
  item selects; `PokemonSelect` keeps `data={[]}` with no selected option).
- **Permanent failures are real.** For punctuation-named species the PokeAPI
  lookup 404s — VG-003 (status `accepted`,
  `docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md`) fixes the slug
  derivation. Until that fix ships in the deployed client, these selects show
  the error placeholder permanently.

## Implementation steps

1. **Add the shared copy and retry handlers.** New
   `src/components/select-retry.ts` exporting:
   - `SELECT_ERROR_PLACEHOLDER = "Couldn't load options — tap to retry"` — the
     ticket Resolution's suggested copy, used verbatim by all four sites.
   - `getSelectRetryHandlers(retry: () => void)` returning an object with
     `onClick: () => retry()` and
     `onKeyDown: (event) => { if (event.key === "Enter") retry(); }`.
     Why these two handlers, grounded in the installed Mantine 9.9.1 source:
     `Select` accepts `onClick` as a named prop and calls it on the input after
     toggling the dropdown (`Select.mjs:174-177` in
     `node_modules/@mantine/core`), so every pointer/tap activation retries; a
     non-searchable select renders a read-only input, and Enter on such an input
     does not synthesize a click, so `onKeyDown` gives keyboard users the same
     recovery. `onKeyDown` is not a destructured Select prop, so it reaches the
     input through the `...others` spread (`Select.mjs:31,142`).

2. **Wire the four components.** In each, add `refetch` to the `useQuery`
   destructure and, in the `isError` branch, replace the
   `placeholder={`Error: ${error}`}` copy with `SELECT_ERROR_PLACEHOLDER` and
   spread `getSelectRetryHandlers(...)`:
   - `src/components/PokemonAbilitySelect.tsx:57-61` — retry calls
     `refetch()`.
   - `src/components/PokemonMoveSelect.tsx:62-66` — same.
   - `src/components/HeldItemSelect.tsx:53-58` — the retry must refetch all
     three underlying queries:
     `() => { heldItems.refetch(); activeHeldItems.refetch(); megaStones.refetch(); }`.
   - `src/components/PokemonSelect.tsx:20-22` — same single-query shape.
     The `error` variable becomes unused in the ability, move, and item
     components — remove it from the destructuring so lint stays clean. Keep the
     pending branches and the `withSelected*` selected-value fallback in `data`
     untouched (spec constraint: keep the selected-value fallback). Why spread
     rather than a wrapper component: the four sites already pass Mantine
     `Select` props through, and the handlers are plain props on the same
     element.

3. **Extend the three existing suites' error assertions.** In
   `src/components/PokemonAbilitySelect.test.tsx:144`,
   `src/components/PokemonMoveSelect.test.tsx:185`, and
   `src/components/HeldItemSelect.test.tsx:235`, replace
   `assert.ok(html.includes("Error: Error: offline"))` with an assertion for
   `SELECT_ERROR_PLACEHOLDER` plus
   `assert.ok(!html.includes("Error: Error: offline"))`, keeping the
   surrounding retained-value assertions unchanged.
   Decision: activation-refetch is not assertable in the repo's node harness —
   the suites render with `renderToStaticMarkup` and no DOM events, which the
   spec's own Verification section already accepts. The copy and the
   selected-value retention are asserted here; the retry interaction is proven
   by the manual runtime check.

4. **Add a PokemonSelect suite.** New
   `src/components/PokemonSelect.test.tsx`, same harness: a rejected
   `pokedexRetrieveOptions({ path: { id: "champions" } })` query renders the
   friendly copy, a pending one renders `Loading...`, and a seeded one renders
   options. Why: `PokemonSelect` changes in this ticket and had no suite (the
   spec flags that gap).

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/PokemonAbilitySelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/HeldItemSelect.test.tsx src/components/PokemonSelect.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — a new shared module and changed component props affect the
  type graph.
- `pnpm exec oxfmt src/components/select-retry.ts src/components/PokemonAbilitySelect.tsx src/components/PokemonMoveSelect.tsx src/components/HeldItemSelect.tsx src/components/PokemonSelect.tsx src/components/PokemonSelect.test.tsx src/components/PokemonAbilitySelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/HeldItemSelect.test.tsx`
- Manual runtime check (mirrors the ticket Verification bullet): block the
  PokeAPI requests in devtools, open a slot's move select, and confirm the
  friendly message shows and activating the select retries; unblock, retry,
  and confirm the options load. Also focus a failed select with the keyboard,
  press Enter, and confirm it refetches.

## Rollback and risks

- **Revert path.** Restore the four components, delete
  `src/components/select-retry.ts` and
  `src/components/PokemonSelect.test.tsx`, and restore the three suites'
  error assertions. No schema, no migrations, no routing.
- **Risk: the friendly copy hides behind a retained selection.** When a value
  is retained, the input shows the selection and the placeholder is invisible;
  the retry affordance still works on activation. This matches the existing
  retained-value behavior the spec requires keeping.
- **Risk: double activation.** A second tap (open then close) fires `onClick`
  again; TanStack coalesces in-flight refetches, so this is harmless.
- **Risk: Enter-only keyboard retry.** Space does not activate a read-only
  input, so Enter is the only key path. If review wants full parity, file a
  follow-up ticket.
- **Follow-up already filed (not folded in):** VG-003 fixes the punctuation
  slug 404s that make some failures permanent; ticket 54 batches the
  held-item lookups. Both stay independent of this plan.

## Completion log (2026-12-21)

**Outcome.** A failed PokeAPI-backed select now shows the fixed message
"Couldn't load options — tap to retry" and retries its failed query when the
user clicks it or presses Enter. Selected values still stay visible in the
error and pending states. The ticket is `completed` after all automated checks
passed; the manual devtools check stays pending the developer's accept review.
I re-checked every citation in Current behavior against branch point `ae92d80`
before editing, and none had drifted.

**What changed**

- Added [`src/components/select-retry.ts`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/select-retry.ts#L1-L13): it exports `SELECT_ERROR_PLACEHOLDER` and `getSelectRetryHandlers`, which returns the click and Enter-key handlers.
- Wired the four selects in their error branches: [`PokemonAbilitySelect.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonAbilitySelect.tsx#L60-L69), [`PokemonMoveSelect.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonMoveSelect.tsx#L65-L74), [`HeldItemSelect.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/HeldItemSelect.tsx#L57-L74), and [`PokemonSelect.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonSelect.tsx#L24-L35). `HeldItemSelect` refetches all three queries. I removed the unused `error` values, kept the pending branches, and kept the selected-value fallbacks in `data`.
- Extended the error assertions in [`PokemonAbilitySelect.test.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonAbilitySelect.test.tsx#L144-L146), [`PokemonMoveSelect.test.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonMoveSelect.test.tsx#L185-L187), and [`HeldItemSelect.test.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/HeldItemSelect.test.tsx#L235-L237).
- Added [`PokemonSelect.test.tsx`](file:///Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders/src/components/PokemonSelect.test.tsx#L48-L82), covering the error copy, the pending state, and seeded species options.
- Copied the plan and spec into the worktree. The ticket moved from `defined` to `in-progress`, then to `completed` after the automated checks passed.

**Deviations from the plan, and why**

1. **Lane mechanics.** `opencode.worktree_create` resolved to the wrong repository (`vgclaw-opencode`). I created a native git worktree at `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-024-select-error-placeholders` on branch `VG-024-select-error-placeholders` and moved the session there. This matches the fallback used by VG-047, VG-048, and VG-052. The stray wrong-repo worktree remains at `/Users/jordanrust/.local/share/opencode/worktree/ff5d07/VG-024-select-error-placeholders` for the developer to remove; I did not remove it.
2. **HTML-encoded apostrophe in test assertions.** `renderToStaticMarkup` writes the placeholder as `Couldn&#x27;t load options — tap to retry`. A direct `html.includes(SELECT_ERROR_PLACEHOLDER)` check failed in the first test run (exit 1, 5 failures). The assertions now check `SELECT_ERROR_PLACEHOLDER.replaceAll("'", "&#x27;")`, which still ties them to the shared constant.
3. **Build environment.** The first `pnpm build` exited 1 because the fresh worktree had none of the six required varlock variables. I added a gitignored `.env.local` with non-secret placeholder values (the procedure VG-052 recorded for VG-050) and re-ran the build, which exited 0. `.env.local` was never committed and held no secret values.
4. **Manual runtime check pending.** The devtools activation-refetch check cannot run from this worktree. It stays pending the developer's accept review.

**Verification evidence (final state, after formatting)**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/PokemonAbilitySelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/HeldItemSelect.test.tsx src/components/PokemonSelect.test.tsx` — exit 0; 23 tests pass, 0 fail.
- `pnpm lint` — exit 0; oxlint and react-doctor report no issues.
- `pnpm build` — exit 0, using the non-secret placeholder `.env.local` from deviation 3.
- `pnpm exec oxfmt src/components/select-retry.ts src/components/PokemonAbilitySelect.tsx src/components/PokemonMoveSelect.tsx src/components/HeldItemSelect.tsx src/components/PokemonSelect.tsx src/components/PokemonSelect.test.tsx src/components/PokemonAbilitySelect.test.tsx src/components/PokemonMoveSelect.test.tsx src/components/HeldItemSelect.test.tsx` — exit 0; 9 files formatted.
