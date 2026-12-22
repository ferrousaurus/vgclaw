---
id: VG-062
name: "Restyle the emerald theme to match the Pokémon Emerald game UI"
description: "The default emerald theme presents an invented forest-green-and-gold look that appears nowhere in the game. Restyle it from the game's real UI, with the 58 stills in docs/references/screenshots/ as the authoritative reference."
category: ui-ux
severity: low
priority: 5
urgency: 3
effort: M
status: completed
files:
  - src/styles/themes.css:1-194
  - src/lib/themes.ts:18-37
  - src/lib/themes.test.ts:16-38
  - src/components/utils/ThemeProvider.tsx:46-58
  - src/components/utils/ThemeModal.tsx:167-176
  - src/styles/app.css:1-7
  - docs/ui-elements.md:14
  - AGENTS.md:26
related: [VG-022, VG-032, VG-035, VG-061]
dependencies: []
---

## Description

### The gap

The default theme is registered as "Pokémon Emerald" (`src/lib/themes.ts:18-37`) and already typesets in the game-style bitmap webfont ("Pokemon Emerald", `src/styles/app.css:1-7`). Its colors are invented, not sampled from the game. The stage is forest green `#244c38`, the frames are green `#2c5c44`, and the accents are gold `#f8d038` (`src/styles/themes.css:1-194`). No surface in the game uses that palette, so the font says Emerald while the chrome does not.

The registry copy advertises the invention: "Deep forest greens, beveled pixel frames, and warm gold accents" (`src/lib/themes.ts:23`). The theme picker shows that copy to users (`src/components/utils/ThemeModal.tsx:167-176`).

### Reference authority

- **Primary reference:** `docs/references/screenshots/` holds 58 Game UI Database stills of the Emerald UI, each 1080 × 720 at 4.5× the native 240 × 160 stage. Sample the theme's values from these directly.
- **Not authoritative:** `docs/ui-elements.md` is a reconstruction report written before these stills were available, and the developer states it is inaccurate. Treat every claim in it as unverified. Confirm any borrowed value against a still before using it. When the work relies on or contradicts one of the doc's claims, verify that claim against a still and correct the doc in the same change. `AGENTS.md:26` currently points sessions at that doc for "Emerald UI geometry/colors"; this ticket supersedes that pointer for theme work.

### What the game UI looks like

Sampled from the stills (JPEG approximations; confirm final values against the reference):

- **Standard dialogue:** near-white paper `#FAFAFC`–`#FFFFFF`, dark-gray ink `#686868`–`#787878`, and a pale one-pixel down-right shadow near `#C8C8C8`. The frame is stepped turquoise → teal banding (`#00E8B8`, `#00B89C`, `#008878`) with cut square corners.
- **Menus and choice boxes:** white panels with a triple slate frame — dark `#45445C`, medium `#69677D`, light `#AAA8B5`. Selection is a small solid gray triangle beside the label, not a filled row. Choice boxes float separately from the dialogue window.
- **Battle mode:** teal message fill `#68A0A4` with a red band `#DF4545` on a dark rim `#40394C`, white text with a dark shadow. HP panels are cream `#FFF8D8` with angular offset shadows. HP bars are thin, outlined, and two-tone — mint `#58F898`/`#28D880` or yellow `#F8D848`/`#E0B830` in charcoal casings `#383B43`; EXP is cyan `#38B8E8`.
- **Full-screen surfaces:** saturated per-screen palettes with horizontal striping. Party rows are blue `#3898D8` — selected rows turn pale cyan `#88DDE8` with an orange-red border `#F08050` — on olive `#8C9828`. The bag stripes blue/lavender `#409FE8`/`#AE80E8` with a cream list `#FFF8C8`. The Pokédex stripes green `#18C848`/`#00A838` with an acid-yellow list `#F0F020`.
- **Depth is pixel-built everywhere:** stepped corners, hard one-pixel highlights, offset rectangular shadows. No soft shadows and no smooth gradients.

### Scope

- **Keep the theme id `emerald`.** Stored preferences and the picker keep working; only the visual definition changes.
- **Re-value tokens, not structure.** `src/styles/themes.css` is the only stylesheet in `src/` with hard-coded hex colors; every component CSS module consumes the `--ui-*` variables. Restyling the emerald block and the registry metadata re-skins every component without structural edits.
- **Tokens only.** Structural component restyling — triangle-cursor selection, capsule meter construction — is out of scope. Components keep their current structure, so the effort stays `M`.
- **Leave red-blue alone.** The `red-blue` block and its overrides (`src/styles/themes.css:196-579`) must not change.
- **Mapping is spec work.** Deciding which app surface (chat, team editor, admin) adopts which game surface family happens in the spec. This ticket fixes the reference and the target look.

## Evidence

All stills share the filename prefix `Pokmon-Ruby-Sapphire-and-Emerald04262023-`; the stamps below complete each name inside `docs/references/screenshots/`.

| Surface family                 | Exemplar stills (stamps)                                        |
| ------------------------------ | ---------------------------------------------------------------- |
| Field dialogue                 | `…011403-86051.jpg`, `…011404-64841.jpg`                         |
| Start menu, save card, yes/no  | `…011405-24674.jpg`, `…011408-30043.jpg`                         |
| Options with color-coded rows  | `…011402-97760.jpg`                                             |
| Poké Mart menu                 | `…011404-86778.jpg`                                              |
| Battle commands, HP, EXP       | `…011404-99769.jpg`, `…011405-2013.jpg`, `…011405-82303.jpg`     |
| Level-up stat popup            | `…011405-99906.jpg`                                             |
| Bag                            | `…011406-99354.jpg`                                              |
| Party list                     | `…011407-82144.jpg`                                              |
| Summary pages                  | `…011407-47809.jpg`, `…011407-64696.jpg`                        |
| Pokédex list                   | `…011408-25501.jpg`                                             |
| Trainer Card                   | `…011408-24528.jpg`                                              |

## Acceptance Criteria

- **Palette traces to the stills.** Every color, bevel, pattern, and shadow value in the emerald block (`src/styles/themes.css:1-194`) is derived from `docs/references/screenshots/`, and no invented forest-green or gold value remains. Verify by inspecting each surface family side-by-side against a named still.
- **Core surfaces read as the game.** Paper surfaces are near-white with dark-gray ink and a pale offset shadow. Menu chrome uses the slate triple-band frame. Dialogue-frame surfaces use stepped turquoise banding. Depth is pixel-built, with no soft shadows or smooth gradients. Verify by inspection against the exemplar stills.
- **Registry copy and colors updated.** `src/lib/themes.ts:18-37` describes the new look (label, subtitle, description) and carries a 10-shade `mantineColors` tuple from the new palette. `pnpm test` passes; the registry shape is covered by `src/lib/themes.test.ts:16-38`.
- **Red-blue unregressed.** The red-blue block and its overrides (`src/styles/themes.css:196-579`) are unchanged, and switching themes in the picker still applies each theme's font and palette. Verify in a dev server by inspecting both themes.
- **Body text stays readable.** Ink-on-paper pairs used for body text keep at least 4.5:1 contrast, computed over the final variable values. Game-faithful accent surfaces (battle-style fills, list stripes) may keep the game's own pairings.
- **Doc corrections land with the work.** Every `docs/ui-elements.md` claim the restyle verified against a still is corrected in the doc in the same change. Claims the work never touched stay for a future pass. Verify by inspection.
- **AGENTS.md names the real reference.** The Emerald UI pointer at `AGENTS.md:26` names `docs/references/screenshots/` as the primary reference, and stops presenting `docs/ui-elements.md` as authoritative while it remains unverified. Verify by inspection.
