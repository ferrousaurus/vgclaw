---
id: VG-005
name: "Remove @pkmn/dex from the client bundle"
description: "The 51 MB @pkmn/dex package (all-gen data inlined in one module) is statically imported by client-side team files. The teams pages pay a multi-MB download and parse for species names, natures, and sprite URLs."
category: performance
severity: high
priority: 8
urgency: 6
effort: M
status: in-progress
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
