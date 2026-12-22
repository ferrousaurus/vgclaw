---
id: VG-005
name: "Remove @pkmn/dex from the client bundle"
description: "The 51 MB @pkmn/dex package (all-gen data inlined in one module) is statically imported by client-side team files. The teams pages pay a multi-MB download and parse for species names, natures, and sprite URLs."
category: performance
severity: high
priority: 8
urgency: 6
effort: M
status: completed
files:
  - src/routes/teams/index.tsx:8
  - src/components/teams/PartySlotCard.tsx:25
  - src/components/teams/PartySlotCard.tsx:52
related: [VG-036, VG-042]
dependencies: []
---

## Problem

`@pkmn/dex`'s `index.mjs` statically inlines `data/abilities.json`, `data/learnsets.json`, etc. for all generations in a single module, so tree-shaking cannot split it (verified: `node_modules/@pkmn/dex/build` is 51 MB). `routes/teams/index.tsx` imports `Dex` only to map ids to display names, and `PartySlotCard.tsx` calls `Dex.natures.all()` eagerly at module scope to build `natureOptions`.

## Evidence

- `src/routes/teams/index.tsx:8-9` — `import { Dex } from "@pkmn/dex"` used for `Dex.species.get(slot.id).name`.
- `src/components/teams/PartySlotCard.tsx:52` — `export const natureOptions = Dex.natures.all().map(...)` at module scope.

## Resolution

Ship the small derived data as static JSON generated at build time: species id → display name, nature options, and sprite ids. Keep `@pkmn/img` (it does not need Dex) or replace with a lookup table. The heavy dataset remains a server-only dependency (see VG-036 for the server-side counterpart).

## Verification

- Run `pnpm build` and confirm the teams route chunk no longer contains the dex data (compare chunk sizes before/after).
- Confirm the teams index still renders species names and the editor still shows natures.

### Build sizes

Baseline `pnpm build` (2026-12-21, before changes; exit 0): the `/teams` route chunk is `dist/client/assets/teams-88y5SKTM.js` (12.90 kB, gzip 4.76 kB). It imports the shared `dist/client/assets/build-rUkEDNxW.js` chunk (1,981.71 kB, gzip 392.25 kB), which contains the `@pkmn/dex` data (species, moves, items, abilities, natures), and the entry `dist/client/assets/index-D2sGEeX0.js` (734.18 kB, gzip 230.83 kB). The editor route chunk `dist/client/assets/_teamId-DXV-kfS6.js` (761.72 kB, gzip 208.36 kB) also imports the same data chunk. A lazy `dist/client/assets/learnsets-RFS6L6QL-CoNdxPXf.js` chunk (3,199.53 kB, gzip 406.85 kB) is emitted for `@pkmn/dex` learnsets.

After `pnpm build` (2026-12-21, final tree; exit 0): the `/teams` route chunk is `dist/client/assets/teams-CDVQK0JP.js` (12.89 kB / 12,893 bytes, gzip 4.80 kB). Its shared `dist/client/assets/build-B8mQbRYl.js` chunk is 538.61 kB / 538,615 bytes (gzip 124.94 kB), down from 1,981.71 kB / 1,981,711 bytes, and contains only the static derived JSON (~440 kB minified) plus `@pkmn/img` data; no `@pkmn/dex` dataset remains. The entry `dist/client/assets/index-Cv2SA0Xf.js` is 734.17 kB (gzip 230.83 kB) and the editor chunk `dist/client/assets/_teamId-NCPW-kwP.js` is 761.42 kB (gzip 208.31 kB). The `learnsets-*.js` chunk is no longer emitted. Total emitted client JavaScript fell from 6,690,065 bytes to 2,047,107 bytes (4,642,958 bytes less). The 51 MB ticket figure is the package size on disk; the emitted minified bundle carried a 1,981.71 kB data chunk plus the lazy 3,199.53 kB learnsets chunk.

### Bundle marker proof

Marker (the minified `missingno` learnset sequence from `node_modules/@pkmn/dex/build/learnsets-J756CRLH.js`, confirmed in the same file after whitespace removal and quote-to-backtick normalization):

```
razorwind:[`1M`],rest:[`1M`],seismictoss:[`1M`],skyattack:[`1L1`],submission:[`1M`],substitute:[`1M`],swordsdance:[`1M`],takedown:[`1M`],teleport:[`1M`],thunder:[`1M`],thunderwave:[`1M`],toxic:[`1M`],triattack:[`1M`],watergun:[`1M`,`1L1`]
```

A search for this marker in `src/` (including `src/lib/teams/data/dex-gen9.json`) returned no matches, and `dist/client` and `dist/server` returned no matches. `grep -rn "@pkmn/dex" src/components src/lib/teams` returns only the server-side `advisor-tools/data.ts` import and the `advisor-tools` metadata/description strings.

### Verification commands

- `pnpm build` (baseline before changes) — exit 0.
- `pnpm build` (final tree after changes and formatting) — exit 0.
- Marker search over `src/`, `dist/client`, `dist/server` — exit 0; no matches.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/teams/PartySlotCard.test.tsx src/lib/teams/showdown.test.ts src/lib/teams/champions-species.test.ts` — exit 0; 25 tests passed, 0 failed.
- `pnpm lint` — exit 0; oxlint clean and react-doctor "No issues found".
- `pnpm exec oxfmt <changed files>` — exit 0.
- Manual `pnpm dev` browser walk-through — not run in this lane: it needs a running Aspire stack with real Discord OAuth credentials and an approved signed-in account; the lane's placeholder `.env.local` cannot sign in. Left for the developer's accept review.
