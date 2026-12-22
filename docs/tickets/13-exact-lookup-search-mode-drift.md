---
id: VG-013
name: "Stop isSearchRequest from flipping exact lookups into searches"
description: "Passing limit/types/category alongside a query silently converts an exact battle-data lookup into a truncated substring search, contradicting the tool's documented contract."
category: functionality
severity: medium
priority: 5
urgency: 4
effort: S
status: completed
files:
  - src/lib/teams/advisor-tools/lookup.ts:49-66
  - docs/ai-advisor-tools.md
related: []
dependencies: []
---

## Problem

The input schema exposes `limit`/`types`/`category` with no per-mode restriction, and `isSearchRequest` treats the presence of any of them — plus `query === undefined` — as "this is a search". A model doing an exact `lookup_battle_data({ query: "Sacred Fire", limit: 5 })` gets a truncated search list instead of the full move detail, and the output reports `status: "search_results"` where a detail lookup was intended. `docs/ai-advisor-tools.md` does not mention this mode flip (soft drift).

## Evidence

- `src/lib/teams/advisor-tools/lookup.ts:49-66` — `return (input.query === undefined || input.types !== undefined || ... input.limit !== undefined)`.

## Resolution

Route to search only when `query === undefined`. With an exact query, reject or ignore filter fields (echo the chosen mode in the output, which it already supports), and document the behavior in `docs/ai-advisor-tools.md`.

## Verification

- Unit test: `lookup_battle_data({ query: "Sacred Fire", limit: 5 })` returns the move detail, not a search summary.
