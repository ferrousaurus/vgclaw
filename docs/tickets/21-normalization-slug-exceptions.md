---
id: VG-021
name: "Add slug exceptions for gendered names in the advisor PokeAPI fallback"
description: "derivePokeApiSlug is ASCII-only, so 'Nidoran♀' derives 'nidoran' and 404s in the PokeAPI backup path. The documented 'bounded identifier translation' bound quietly does not hold for these names."
category: functionality
severity: low
priority: 3
urgency: 3
effort: S
status: completed
files:
  - src/lib/teams/advisor-tools/normalization.ts:43-47
  - docs/ai-advisor-tools.md
related: [VG-003]
dependencies: []
---

## Problem

Same root cause class as VG-003, but on the advisor's PokeAPI fallback path: when the package dataset lacks a move/ability/item and the model supplies a name like "Nidoran♀", the derived slug is wrong and the tool returns a structured `unknown_reference`/`pokeapi_resource_not_found` rather than wrong data — so severity is low, but the documented bound doesn't hold.

## Resolution

Add a small slug exception table (`nidoran-f`/`nidoran-m`, mirroring the existing Tauros `breed` special case), and note the exception list in `docs/ai-advisor-tools.md`.

## Verification

- Unit test: `derivePokeApiSlug("Nidoran♀") === "nidoran-f"` and the backup lookup resolves.
