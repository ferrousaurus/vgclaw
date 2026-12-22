---
id: VG-036
name: "Defer the advisor dataset build out of module scope"
description: "advisor-tools/data.ts runs a full Champions dex scan plus a per-species learnset scan at import time, and the import chain loads it at server boot for every SSR path — every cold start pays the full parse-and-build before serving anything."
category: performance
severity: medium
priority: 6
urgency: 5
effort: M
status: defined
files:
  - src/lib/teams/advisor-tools/data.ts:187-236
  - src/routes/api/chat.ts:6
related: [VG-005]
dependencies: []
---

## Problem

Module scope runs `championsDex.species.all()`, `learnsetMoveNames(species)` for every species (iterating the full Champions learnset with per-move `championsDex.moves.get`), plus `moves.all()`, `abilities.all()`, `items.all()`, and a mega-form map build. Import chain verified: `api/chat.ts:6 → advisor-tools/index.ts → data.ts`, and the route file is imported by the generated route tree, so this executes at process start — for every SSR request path, not just chat.

## Resolution

Gate the dataset build behind a lazy memoized singleton (`await getDataset()`), or precompute the derived maps (`pokemonByKey`, `movesByKey`, `typeChart`, mega forms) into a vendored JSON at build time so cold start reads one file.

## Verification

- Boot the server and time the first non-chat request: confirm it no longer blocks on the dataset build (or that build time absorbs it in the precomputed variant).
