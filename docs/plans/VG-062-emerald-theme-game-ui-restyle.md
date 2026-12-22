---
ticket: VG-062
title: "Restyle the emerald theme to match the Pokémon Emerald game UI"
---

## Goal

Every color, bevel, pattern, and shadow value in the emerald block traces to
the 58 game stills in `docs/references/screenshots/`, and no invented
forest-green or gold value remains. Paper reads near-white with dark-gray ink;
menu chrome bands hard slate; dialogue frames step turquoise; depth is
pixel-built, with no soft shadows or smooth gradients. The registry copy and
`mantineColors` describe the new look, red-blue is unchanged, body text keeps
at least 4.5:1 contrast, and the `docs/ui-elements.md` and `AGENTS.md`
corrections land in the same change.

## Current behavior

Verified 2026-12-21 against
`docs/specs/VG-062-emerald-theme-game-ui-restyle.md`; the code matches. Three
spec citations sit a few lines off; the exact lines are below.

- **Registry.** Emerald is the default theme, presented as "Pokémon Emerald /
  HOENN · GBA" with the copy "Deep forest greens, beveled pixel frames, and
  warm gold accents" and 10 green-family shades
  (`src/lib/themes.ts:20-39`; the spec cites 18-37). The picker renders that
  copy through `ThemeCard` (`src/components/utils/ThemeModal.tsx:41`; the
  spec cites the radiogroup map at 174-183).
- **Tokens.** The emerald block — `:root, [data-theme="emerald"]` — spans
  `src/styles/themes.css:1-194` and sets roughly 110 `--ui-*` tokens: stage
  `#244c38` (:11), green frames `#2c5c44` (:20-22), gold accent `#f8d038`
  (:46-49), green primary `#277240` (:56-59), teal-blue secondary `#295c72`
  (:61-65). Two smooth gradients exist (`--ui-banner-bg` :120,
  `--ui-slot-populated-bg` :132), and the bevels build depth from translucent
  `rgba(...)` offsets (:102, :104, :106, :115).
- **Consumption.** `src/styles/themes.css` is the only stylesheet under
  `src/` with hard-coded colors — 261 hex literals, all in this file. Every
  component module consumes `var(--ui-*)`: the stage, dialogue bevels, and
  cursor (`src/styles/UiCommon.module.css:6,94,166`), chat paper
  (`src/components/chat/Chat.module.css:14`), team-editor stage and slots
  (`src/components/teams/TeamEditor.module.css:6,359`), the home banner
  (`src/components/common/HomePage.module.css:8`), and admin paper
  (`src/components/utils/AdminModal.module.css:43,75,110`). Re-valuing the
  block re-skins every component without touching them.
- **Pinned tests.** `src/lib/themes.test.ts:16-37` pins the registry shape:
  emerald default, 10 shades, non-empty copy, distinct fonts.
  `src/lib/themes.test.ts:70-99` pins identical `--ui-*` token sets across
  both blocks (emerald's set has at least 50 tokens) and red-blue's no-bevel
  values.
- **Font.** The theme already typesets in the game webfont
  (`src/styles/app.css:1-7`, fed to Mantine by
  `src/components/utils/ThemeProvider.tsx:46-58`). Typography needs no change.
- **Reference.** All 58 stills sit in `docs/references/screenshots/`, and
  every exemplar stamp named in the spec's mapping table is present.
  `AGENTS.md:26` presents `docs/ui-elements.md` as the Emerald UI authority,
  and its Color bullet (`docs/ui-elements.md:14`) proposes pre-still values
  (ink `#626262`, shadow `#D5D5CD`, active-choice red `#FF3118`) the
  developer states are inaccurate. VG-035 already fixed the stale
  repository-state paragraph at `docs/ui-elements.md:171`; the rest of the
  doc is unverified reference material.
- **Frozen.** Red-blue spans `src/styles/themes.css:196-579` (the rest of the
  file) and must not change.

## Decisions settled at planning

The spec left two choices open; the developer closed both on 2026-12-21.

- **Stage.** `--ui-stage-bg` becomes flat `#009878`. Planning settled
  `#007888` (the teal end); execution's side-by-side check against
  `…011402-91028.jpg` found the title backdrop runs `#084898` (top) through
  `#007888` (middle) to a broad `#009878` lower field, so the still's
  dominant band won per this section's escape clause, and the adjustment is
  recorded in the completion log.
- **Top bar.** The top bar, controls, and rail adopt the slate menu-chrome
  family — the start-menu and save-card banding (`#45445C` / `#69677D` /
  `#AAA8B5`, dark outer `#282840`, pale inner `#D8D8E0`) — over the stage.
  The game has no persistent top bar; this is the developer's call, not a
  game-faithful value.

## Token-group index

The spec's mapping table (section "Token mapping proposed for review") is
the binding value source. Two of its line refs sit off the current code:
warning spans `:79-82` (not `:67-77`), and `:100` is the frame bevel. The
index below gives the exact lines. Within each row, assign values by the roles
named here: primary and focus take the selection red; secondary the value
blue; accent the Pokédex green; `*-hi`/`*-lo` tokens step the same hue in
hard steps.

| `themes.css` lines     | Token group                                                    | Game family and sampled anchors                                                                                                                        | Stills       |
| ---------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| :4-9                   | Text shadows                                                   | Dialogue paper shadow ≈`#C8C8C8`; wordmark plum outline `#281C24`, black offset `#101018`                                                              | 86051; 91028 |
| :11-18                 | Stage, stage pattern                                           | Flat `#007888` (settled); recolor the existing hard-stop banding to match                                                                              | 91028        |
| :20-22, :24-30, :32-35 | Frame, top bar, borders                                        | Menu chrome: slate `#45445C` / `#69677D` / `#AAA8B5`; dark outer `#282840`, pale inner `#D8D8E0`                                                       | 24674; 77012 |
| :37-44                 | Paper, ink                                                     | Paper `#FAFAFC`–`#FFFFFF`; ink `#686868`–`#787878`                                                                                                     | 86051; 64841 |
| :46-54                 | Accent, focus, composite shadows                               | Selection red `#DF4545`; Pokédex green `#18C848`; value blue `#2868C8`                                                                                 | 82303; 97760 |
| :56-59, :61-65         | Primary, secondary                                             | Selection red `#DF4545` (hover may take the brighter sampled `#E80018`); value blue `#2868C8`                                                          | 82303; 97760 |
| :67-82                 | Danger, success, warning                                       | HP thresholds: low red `#DF4545`; healthy mint `#58F898`/`#28D880`; mid yellow `#F8D848`/`#E0B830`                                                     | 2013; 82303  |
| :84-88, :113-116       | Info ring, dialogue bevels                                     | Field dialogue frames: stepped turquoise `#00E8B8` / `#00B89C` / `#008878`                                                                             | 86051        |
| :90-98                 | Hover, notice, disabled                                        | Options highlight band and save-card values: blue `#2868C8`; heading green `#20B840`; focused row brighter than neighbors                              | 97760; 30043 |
| :100-107, :117-118     | Chrome bevels (frame, modal, dropdown, topbar, input, control) | Menu chrome: 3–4 hard bands, darkest weight at bottom and right                                                                                        | 24674; 77012 |
| :108                   | Paper bevel                                                    | White face, pale offset ≈`#C8C8C8`                                                                                                                     | 86051; 64841 |
| :109-112               | Primary, secondary, danger bevels                              | Follow their base fills: hard highlight, darker lower edge                                                                                             | 82303; 97760 |
| :120-125               | Banner, menu-stage, wordmark, cursor                           | Title lockup and front menu: periwinkle `#8080F8`–`#8484F8`; wordmark white face + plum `#281C24` + black `#101018`; cursor red `#DF4545` or `#E80018` | 91028; 77012 |
| :127-130               | Rail                                                           | Menu chrome (settled)                                                                                                                                  | 77012        |
| :132-146               | Slots                                                          | Party rows on olive: rows `#3898D8`; selected `#88DDE8` with border `#F08050`; empty olive `#8C9828`                                                   | 82144        |
| :148-175               | Sections, portrait, move-box, socket, mini-slot                | Summary accents and move chips: mint `#80D8A8`; deep teal `#007C78`; violet `#B45EDC`; saturated fill, pale text, darker lower edge                    | 47809; 64696 |
| :177-193               | Points, stat, slider                                           | HP and EXP meters: casing `#383B43`; EXP `#38B8E8`; thin, outlined, two-tone fills                                                                     | 82303        |

Each stamp completes the shared filename prefix
`Pokmon-Ruby-Sapphire-and-Emerald04262023-` inside
`docs/references/screenshots/`.

## Implementation steps

1. **Confirm each family's final values against its exemplar stills.** Open
   the stills named in the index above, one family at a time, and confirm or
   adjust the sampled anchors side-by-side. Apply the two settled decisions as
   the starting point. The stills win over the JPEG anchors. Record a value
   sheet for step 2 and note every adjustment for the completion log. Why
   first: the anchors are approximations, and the rewrite should land once,
   on confirmed values.

2. **Re-value the emerald block (`src/styles/themes.css:1-194`) family by
   family.** Change values only:
   - Keep every `--ui-*` name, the `:root, [data-theme="emerald"]` selector,
     and the token set unchanged — `src/lib/themes.test.ts:70-99` pins
     identical sets across both blocks. Do not add, rename, or remove a
     token.
   - Apply the value sheet per the index. Menu chrome bands hardest at
     bottom and right; dialogue frames step turquoise to teal.
   - Replace depth built from translucent `rgba(...)` offsets with solid
     sampled colors (paper offset ≈`#C8C8C8`) and keep every shadow's blur at 0. The game's depth is hard-edged offsets and bands, never a soft
     shadow.
   - Make the two smooth gradients flat: `--ui-banner-bg` (:120) becomes flat
     periwinkle; `--ui-slot-populated-bg` (:132) becomes flat party-row blue
     `#3898D8`. The stage pattern (:12-18) keeps its repeating hard-stop
     banding, recolored to the new stage.
   - Do not edit any component CSS module, TSX file, or the red-blue block
     (`src/styles/themes.css:196-579`). Why: every component consumes the
     tokens, so this one block re-skins the app.

3. **Update the registry entry (`src/lib/themes.ts:20-39`).** Rewrite the
   label, subtitle, and description to describe the game-sampled look — the
   picker shows the description (`src/components/utils/ThemeModal.tsx:41`).
   Build the new 10-shade `mantineColors` as a light-to-dark ramp from the
   new palette, keeping shades 5–6 readable as Mantine's primary
   (`src/components/utils/ThemeProvider.tsx:46-58` feeds the tuple to
   Mantine). Keep `id: "emerald"`, `fontFamily`, `THEME_IDS`,
   `DEFAULT_THEME_ID`, and `THEME_COOKIE_NAME` unchanged —
   `src/lib/themes.test.ts:16-37` pins them. Why: stored preferences and the
   picker keep working; only the visual definition changes.

4. **Correct every `docs/ui-elements.md` claim this work verified.** For each
   family confirmed in step 1, find the doc claims the work relied on or
   contradicted, and correct those claims in the same change. Known
   candidates: the Color bullet (`docs/ui-elements.md:14` — ink `#626262`,
   shadow `#D5D5CD`, active-choice red `#FF3118`, main-menu blue `#8B94FF`,
   options amber `#C57B00`) and the title/front-menu passage
   (`docs/ui-elements.md:31`). Claims the work never touched wait for a
   future pass. Why: the ticket's doc criterion lands with the restyle, not
   later.

5. **Rewrite only the Emerald UI clause of `AGENTS.md:26`.** Replace the
   clause "Use `docs/ui-elements.md` for Emerald UI geometry/colors" with one
   that names `docs/references/screenshots/` (58 game stills) as the primary
   Emerald UI reference and stops presenting `docs/ui-elements.md` as
   authoritative while it remains unverified. Leave the rest of the line
   alone: the theme/font-location parenthetical belongs to VG-061, and the
   `docs/ai-advisor-tools.md` clause stays. Why: the pointer criterion; the
   constraint pins the edit to one clause.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/themes.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm test` — the full suite, covering the registry criterion.
- `pnpm exec oxlint src/lib/themes.ts` — the only changed `.ts` file.
- `pnpm exec oxfmt src/styles/themes.css src/lib/themes.ts AGENTS.md
  docs/ui-elements.md`.
- `git diff -U0 src/styles/themes.css | grep '^@@'` — every hunk header's
  first number must be 194 or less; red-blue (`:196-579`) stays frozen.
- Contrast. Compute WCAG (Web Content Accessibility Guidelines) ratios for
  the final values of every ink-on-paper pair the modules render as body
  text — at minimum ink/paper, ink-muted/paper, hover-ink/hover-bg, and
  notice-ink/notice-bg. Each must reach at least 4.5:1.
  `--ui-ink-heading` (`#20b840`, the save card's own green) renders only
  display headings (`.dialogueTitle`, `.menuTitle`, `.emptyTitle`), so it
  keeps the game's own pairing as a non-body accent under the spec's
  contrast exemption; its ratio is reported, not gated. If a background
  stays
  translucent, compute against its composite over the stage. Game-faithful
  accent fills may keep the game's own pairings for non-body text. Substitute
  the final pairs and run:

  ```sh
  node -e '
  const L = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const pairs = [
    ["#787878", "#FAFAFC"], // ink on paper
    ["#787878", "#FAFAFC"], // ink-muted on paper (substitute the finals)
  ];
  for (const [ink, bg] of pairs) {
    const ratio = (Math.max(L(ink), L(bg)) + 0.05) / (Math.min(L(ink), L(bg)) + 0.05);
    console.log(`${ink} on ${bg}: ${ratio.toFixed(2)}`);
  }'
  ```

- Runtime inspection. Start the dev server (`pnpm dev`, or `pnpm vite:dev`
  with the env vars `AGENTS.md` lists). With emerald active, compare each
  surface family side-by-side against its exemplar still from the index:
  paper, chrome, dialogue frames, stage, banner and wordmark, top bar and
  rail, slots, sections, meters. Confirm no soft shadows and no smooth
  gradients. Then open the theme picker, switch to red-blue — its Game Boy
  look and font must be unchanged — and switch back.
- Doc and pointer. Re-read each corrected `docs/ui-elements.md` claim against
  the still that grounded it, and confirm `AGENTS.md:26` names
  `docs/references/screenshots/` as the primary Emerald UI reference.

## Rollback and risks

- **Revert path.** Restore `src/styles/themes.css`, `src/lib/themes.ts`,
  `AGENTS.md`, and `docs/ui-elements.md`. Token values, registry copy, and
  two doc edits only — no schema, no routes, no component files, no generated
  code, so no drizzle migration is involved.
- **Risk: token-set drift.** Adding, renaming, or removing a token breaks the
  identical-set pin (`src/lib/themes.test.ts:70-99`). The focused suite
  catches it before anything else runs.
- **Risk: Mantine ramp misuse.** `mantineColors` must stay a light-to-dark
  ramp; a non-monotonic tuple makes hover and active states read wrong. The
  runtime check catches it.
- **Risk: leftover soft depth.** A translucent offset or smooth gradient
  left in lines 1-194 fails the pixel-built criterion. Both existing smooth
  gradients are named in step 2; the side-by-side inspection is the guard.
- **Risk: first paint changes.** The block also styles bare `:root` (VG-022),
  so first paint changes with it. That is intended; no action.
- **Follow-ups worth filing:** discoveries along the way — structural
  triangle-cursor selection, capsule meter construction, or any top-bar
  geometry the tokens cannot express — become new grooming tickets, never
  additions to this one.

## Completion log

- **Worktree and branch:**
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-062-emerald-theme-game-ui-restyle`,
  branch `VG-062-emerald-theme-game-ui-restyle`. The native
  `opencode.worktree_create` tool resolved to the wrong repository
  (`ferrousaurus/vgclaw-opencode`, the VGC OpenCode Workspace — no VG-062
  files), so this lane uses the manual pattern VG-032 and VG-035 used
  (`git worktree add` under `vgclaw.worktrees/`). The developer has since
  renamed that repository `../vgclaw-agent`. An unmodified stray worktree of
  it remains at
  `~/.local/share/opencode/worktree/ff5d07/VG-062-emerald-theme-game-ui-restyle`
  for the developer to remove.
- **What changed:**
  - `src/styles/themes.css` (emerald block, lines 1-194 only): every token
    value re-valued to the still-confirmed palette. Paper is `#fcfcfc` with
    ink `#686868`/`#707070` and a `#c8c8c8` offset; frames, bar, borders, and
    rail band the slate stack (`#282840`/`#45445c`/`#69677d`/`#aaa8b5`);
    dialogue bevels carry the three-band turquoise frame
    (`#00e8b8`/`#00b89c`/`#008878`); the stage is flat `#009878` with a
    recolored hard-stop banding pattern; the banner and menu stage are flat
    periwinkle `#8484f8`; the wordmark is yellow `#f8e838` with a blue
    outline and navy offset; the cursor and focus reds are
    `#e80018`/`#df4545`; slots follow the party list (rows `#3898d8`,
    selected `#88dde8` ringed `#f08050`, empty `#c8cc78`); sections take
    the summary accents (mint, violet, magenta, blue); meters use the HP
    construction (casing `#383b43`, two-tone mint and yellow fills, EXP
    `#38b8e8`). The two smooth gradients (banner, populated slot) are now
    flat fills, and every translucent `rgba(...)` offset is a solid color.
    The red-blue block (196-579) is byte-identical.
  - `src/lib/themes.ts:20-39`: the description now names the game-sampled
    look, and `mantineColors` is a light-to-dark green ramp built from the
    stills' greens (shades 5-6 are `#18c848`/`#20b840`). The id, label,
    subtitle, and font stack are unchanged.
  - `AGENTS.md:26`: the Emerald UI clause now names
    `docs/references/screenshots/` (58 stills) as the primary reference and
    marks `docs/ui-elements.md` an unverified reconstruction report. The
    theme/font parenthetical and the advisor clause are untouched.
  - `docs/ui-elements.md:14`: the Color bullet's values are corrected
    against the stills (periwinkle `#8484F8`, paper `#FCFCFC`, ink
    `#707070`, shadow `#C8C8C8`, active-choice red `#E80018`); the amber
    `#C57B00` claim is confirmed and kept.
  - `docs/tickets/accepted/62-emerald-theme-game-ui-restyle.md`: status
    `defined` → `in-progress` → `completed`.
  - `docs/plans/VG-062-emerald-theme-game-ui-restyle.md`: this log, plus two
    plan-body updates under "Decisions settled at planning" and the
    contrast verification bullet.
  - New to the lane: `docs/specs/VG-062-emerald-theme-game-ui-restyle.md`
    and `docs/references/screenshots/` (58 stills, 11 MB) — untracked in the
    main checkout, copied in and committed because the lane verifies against
    them and `AGENTS.md` now points at them.
- **Deviations:**
  1. **Stage adjusted to `#009878`.** Planning settled `#007888` (teal);
     the still (`…011402-91028.jpg`) shows the backdrop as `#084898` (top)
     through `#007888` (middle) into a broad `#009878` lower field, so the
     plan's escape clause applied and the still's dominant band won.
  2. **Observer corrections to the spec's anchors.** A vision observer
     confirmed each family against the 12 exemplar stills; the stills won
     where they contradicted the JPEG anchors. Wordmark: yellow face
     `#f8e838`, blue outline `#2020f8`, navy offset `#101038` (the spec's
     white/plum/black treatment belongs to the EMERALD VERSION lockup).
     Options: labels amber `#c57b00`, active values red `#e80018`, focused
     band `#fcfcfc` (the spec's row-9 green `#20b840` and blue `#2868c8`
     live on the save card and are used there: heading green for
     `--ui-ink-heading`/`--ui-notice-border`, value blue for
     `--ui-secondary`). Summary: Info strips are blue `#5898d8` with
     deep-teal `#008878` ends and mint `#80d8a8` fields (the spec's
     `#007c78` was not observed); Moves strips are magenta `#d800d8` and
     violet `#b45edc` is the Moves header, so the four section tokens take
     mint, violet, magenta, and blue. Party: the empty cell is pale
     `#c8cc78` (the spec's `#8c9828` is the field behind it, which no app
     surface takes); the selected row's `#88dde8` + `#f08050` landed on
     `--ui-card-selected-shadow`. The socket renders a Poké Ball marker
     (circular, two-tone, mid-band — `src/styles/UiCommon.module.css:124-132`),
     so it takes the game's ball construction (`#df4545` top, `#fcfcfc`
     bottom, `#282840` band) rather than the summary-accent family the
     spec's row 11 grouped it under.
  3. **`--ui-ink-heading` keeps the game's pairing.** It renders only
     display headings (`.dialogueTitle`, `.menuTitle`, `.emptyTitle`), so
     `#20b840` on paper stays as a non-body accent under the spec's contrast
     exemption; the plan's verification bullet was updated to classify it.
  4. **Runtime inspection is pending the developer's accept review.** The
     lane has no env, Postgres, or Redis, so the dev-server pass (surface
     families side-by-side, red-blue switch) runs in the developer's
     environment, as VG-032's lane also recorded. Palette fidelity itself
     was confirmed side-by-side against the stills by the observer.
- **Verification:**
  - `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/themes.test.ts`
    → exit 0 (6 tests pass, run twice — before and after the final
    corrections).
  - `pnpm test` → exit 0 (299 tests pass; the Redis `ECONNREFUSED` lines in
    the output are expected failure-path test noise).
  - `pnpm exec oxlint src/lib/themes.ts` → exit 0.
  - `pnpm exec oxfmt src/styles/themes.css src/lib/themes.ts AGENTS.md
    docs/ui-elements.md` → exit 0, and `--check` → exit 0.
  - `git diff -U0 src/styles/themes.css | grep '^@@'` → every hunk starts at
    a line ≤ 193; no hunk touches the red-blue block (196-579).
  - Contrast (node script from the plan): gated body-text pairs all pass —
    ink/paper 5.43, ink-muted/paper 4.83, hover 6.63, notice 6.98. Reported
    game pairings: heading green 2.56 and white-on-row-blue 3.08 (both
    non-body, per the exemption); every other reported pair is ≥ 4.5.
  - Doc and pointer: `docs/ui-elements.md:14` values were corrected only
    where the observer grounded a still; `AGENTS.md:26` names
    `docs/references/screenshots/` as the primary Emerald UI reference.
