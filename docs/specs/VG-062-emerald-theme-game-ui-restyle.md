---
kind: spec
ticket: VG-062
verified: 2026-12-21
---

# Restyle the emerald theme to match the Pokémon Emerald game UI

**Purpose:** Review the sampled token mapping that replaces the invented emerald palette, and approve it for planning.
**Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Registry.** Two themes are registered — `emerald` (default) and `red-blue` (`src/lib/themes.ts:3-7`). The emerald entry presents "Pokémon Emerald / HOENN · GBA" with the copy "Deep forest greens, beveled pixel frames, and warm gold accents" and 10 green-family `mantineColors` shades (`src/lib/themes.ts:18-37`). The theme picker shows that copy to users (`src/components/utils/ThemeModal.tsx:167-176`).
- **Tokens.** The look lives in one block — `:root, [data-theme="emerald"]` (`src/styles/themes.css:1-194`) — which also styles bare `:root`, so first paint is always emerald (see VG-022). The block sets roughly 110 `--ui-*` tokens: a forest-green stage `#244c38` with a scanline pattern (`:11-18`), green frames `#2c5c44` (`:20-22`), gold accent `#f8d038` (`:46-49`), green primary `#277240` (`:56-59`), and teal-blue secondary `#295c72` (`:61-65`). None of these values appears in the game's UI.
- **Consumption.** `src/styles/themes.css` is the only stylesheet under `src/` containing hard-coded hex colors. Every component module consumes `var(--ui-*)`: the app stage, dialogue bevels, and cursor (`src/styles/UiCommon.module.css:6,94,166`), chat paper (`src/components/chat/Chat.module.css:14`), team-editor stage and slots (`src/components/teams/TeamEditor.module.css:6,359`), the home banner (`src/components/common/HomePage.module.css:8`), and admin paper (`src/components/utils/AdminModal.module.css:43,75,110`). Changing the block's values re-skins every component without touching them.
- **Pinned architecture.** `src/lib/themes.test.ts:70-99` requires both theme blocks to define identical `--ui-*` token sets (emerald's set has at least 50 tokens) and pins red-blue's no-bevel values. `src/lib/themes.test.ts:16-37` pins the registry shape: emerald default, 10 shades, non-empty copy, distinct fonts.
- **Font.** The emerald theme already typesets in the game-style webfont `"Pokemon Emerald"` (`src/styles/app.css:1-7`, `src/lib/themes.ts:24`), fed to Mantine by `buildMantineTheme` (`src/components/utils/ThemeProvider.tsx:46-58`). Typography needs no change.
- **Reference.** The 58 game stills sit in `docs/references/screenshots/` (each 1080 × 720, 4.5× the native 240 × 160 stage). `docs/ui-elements.md:14` proposes palette values but was written before the stills were available; the developer states it is inaccurate, so it bounds nothing here.

## Required end state

Each item mirrors a criterion in `docs/tickets/accepted/62-emerald-theme-game-ui-restyle.md`:

- **Palette traces to the stills.** Every color, bevel, pattern, and shadow value in the emerald block (`src/styles/themes.css:1-194`) follows the token mapping below, and no invented forest-green or gold value remains.
- **Core surfaces read as the game.** Paper surfaces are near-white with dark-gray ink and a pale offset shadow; menu chrome uses hard slate banding; dialogue-frame surfaces use stepped turquoise banding; depth is pixel-built, with no soft shadows or smooth gradients.
- **Registry copy and colors updated.** `src/lib/themes.ts:18-37` describes the new look and carries a 10-shade `mantineColors` tuple from the new palette.
- **Red-blue unregressed.** The red-blue block and its overrides are unchanged, and the picker still applies each theme's font and palette.
- **Body text stays readable.** Ink-on-paper pairs used for body text keep at least 4.5:1 contrast; game-faithful accent fills may keep the game's own pairings for non-body text.
- **Doc corrections land with the work.** Every `docs/ui-elements.md` claim the restyle verified against a still is corrected in the same change; untouched claims wait for a future pass.
- **AGENTS.md names the real reference.** The Emerald UI pointer at `AGENTS.md:26` names `docs/references/screenshots/` as primary and stops presenting `docs/ui-elements.md` as authoritative.

### Token mapping proposed for review

Anchors are JPEG approximations sampled from the stills; the implementation confirms final values side-by-side against the exemplar. Stamps complete the shared filename prefix `Pokmon-Ruby-Sapphire-and-Emerald04262023-` inside `docs/references/screenshots/`.

| App tokens (`src/styles/themes.css`)                                                         | Game family                                                                                            | Sampled anchors                                                                                                                                             | Exemplar stills                          |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Paper, ink, paper bevels, text shadows (`:37-44`, `:100`, `:104-108`, `:117-118`)            | Standard dialogue                                                                                      | paper `#FAFAFC`–`#FFFFFF`; ink `#686868`–`#787878`; offset shadow ≈`#C8C8C8`                                                                                | `…011403-86051.jpg`, `…011404-64841.jpg` |
| Frames, borders, bevel-frame/modal/dropdown/control (`:20-22`, `:32-35`, `:100-106`, `:118`) | Menu chrome — 3–4 hard bands, darkest weight at bottom and right                                       | slate `#45445C` / `#69677D` / `#AAA8B5`; front-menu rows add dark outer `#282840` and pale inner `#D8D8E0`                                                  | `…011405-24674.jpg`, `…011402-77012.jpg` |
| Bevel-dialogue, bevel-strip, info ring (`:84-88`, `:113-116`)                                | Field dialogue frames — stepped turquoise to teal, cut corners                                         | `#00E8B8` / `#00B89C` / `#008878`                                                                                                                           | `…011403-86051.jpg`                      |
| Stage and stage pattern (`:11-18`)                                                           | Title backdrop — broad flat bands, no smooth gradient                                                  | one flat stage color from `#007888` (teal) to `#009878` (green); recolor the existing banding pattern to match                                              | `…011402-91028.jpg`                      |
| Banner, menu-stage, wordmark, cursor (`:120-125`)                                            | Title lockup and front menu                                                                            | menu stage periwinkle `#8080F8`–`#8484F8`; wordmark white face, plum outline `#281C24`, black offset shadow `#101018`; selection red `#DF4545` or `#E80018` | `…011402-91028.jpg`, `…011402-77012.jpg` |
| Top bar, controls, rail (`:24-30`, `:127-130`)                                               | No persistent top bar exists in the game — adopt menu chrome over the stage (developer call at review) | slate anchors as above                                                                                                                                      | `…011402-77012.jpg`                      |
| Primary, secondary, accent, focus (`:46-65`)                                                 | Selection red and per-screen value accents                                                             | red `#DF4545`; Pokédex green `#18C848`; value blue `#2868C8`                                                                                                | `…011405-82303.jpg`, `…011402-97760.jpg` |
| Danger, success, warning (`:67-77`)                                                          | HP thresholds                                                                                          | low red `#DF4545`; healthy mint `#58F898`/`#28D880`; mid yellow `#F8D848`/`#E0B830`                                                                         | `…011405-2013.jpg`, `…011405-82303.jpg`  |
| Hover, notice, disabled (`:90-98`)                                                           | Options highlight band and save-card values                                                            | value blue `#2868C8`; heading green `#20B840`; focused row brighter than neighbors                                                                          | `…011402-97760.jpg`, `…011408-30043.jpg` |
| Slots (`:132-146`)                                                                           | Party rows on olive                                                                                    | rows `#3898D8`; selected `#88DDE8` with border `#F08050`; empty olive `#8C9828`                                                                             | `…011407-82144.jpg`                      |
| Sections, portrait, move-box, socket, mini-slot (`:148-175`)                                 | Summary accents and move chips — saturated fill, pale text, darker lower edge                          | mint `#80D8A8`; deep teal `#007C78`; violet `#B45EDC`                                                                                                       | `…011407-47809.jpg`, `…011407-64696.jpg` |
| Points, stat, slider (`:177-193`)                                                            | HP and EXP meter construction — thin, outlined, two-tone                                               | casing `#383B43`; EXP `#38B8E8`; two-tone fills                                                                                                             | `…011405-82303.jpg`                      |

Two choices are open for your review: the stage color within the title band's teal-to-green range, and the top-bar family (row 6), which has no game precedent.

## Constraints

- **Tokens only, names pinned.** Change values inside the emerald block and keep every `--ui-*` name, so both blocks keep identical token sets (`src/lib/themes.test.ts:70-99`). No component CSS module or TSX edits, and no structural restyle — triangle-cursor selection and capsule meter construction are out of scope.
- **Id and registry shape stay.** `emerald` remains the id and default; `THEME_IDS`, `DEFAULT_THEME_ID`, and the font stacks are untouched (`src/lib/themes.test.ts:16-37`).
- **Red-blue is frozen.** No edits in `src/styles/themes.css:196-579`. Red-blue defines its own values for the shared token names, so emerald value changes cannot leak into it.
- **Reference discipline.** Sample from `docs/references/screenshots/`; verify final values against the stills, not the JPEG anchors alone. `docs/ui-elements.md` bounds nothing; correct each of its claims the work verifies, in the same change.
- **AGENTS.md stays surgical.** Rewrite only the Emerald-UI-reference clause of `AGENTS.md:26`; the theme/font-location clause on the same line belongs to VG-061.
- **One problem.** Discoveries along the way become new grooming tickets, not additions to this one.

## Verification

- **Focused suite:** `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/themes.test.ts` — the `--tsconfig` flag is mandatory.
- **Full suite:** `pnpm test`, covering the registry criterion.
- **Lint and format:** `pnpm exec oxlint <changed .ts files>` and `pnpm exec oxfmt <changed files>`. Expected changed set: `src/styles/themes.css`, `src/lib/themes.ts`, `AGENTS.md`, `docs/ui-elements.md`.
- **Red-blue frozen:** the diff of `src/styles/themes.css` contains no hunk touching lines 196–579.
- **Runtime inspection:** start the dev server (`pnpm dev`, or `pnpm vite:dev` with the env vars AGENTS.md lists). With emerald active, compare each surface family side-by-side against its exemplar still from the mapping table. Then open the theme picker, switch to red-blue — its Game Boy look and font must be unchanged — and switch back.
- **Contrast:** compute WCAG ratios for the final ink-on-paper pairs; body-text pairs reach at least 4.5:1.
- **Doc and pointer:** inspect `docs/ui-elements.md` corrections against the stills that grounded them, and confirm `AGENTS.md:26` names `docs/references/screenshots/` as the primary reference.
