---
id: VG-054
name: "Stop HeldItemSelect from scanning the roster once per item"
description: "HeldItemSelect calls getRosterReference once per held item to build its option list. Each call re-scans the roster reference data, so the select pays a per-item scan cost it could pay once per data change."
category: performance
severity: low
priority: 3
urgency: 2
effort: S
status: grooming
files:
  - src/components/HeldItemSelect.tsx:64-70
related: [VG-005]
dependencies: []
---

## Description

The held-item option list is built in a loop
(`src/components/HeldItemSelect.tsx:64-70`). For every entry in
`heldItems.data`, `activeHeldItems.data`, and `megaStones.data`, the loop
calls `getRosterReference("item", item.name)`. Each call looks the name up
in the roster reference data again, and the loop reruns on every render that
reaches this path.

The output is correct today. The cost is not: the same dataset is scanned
once per item instead of once per data change.

VG-005 moves the roster reference data off the client Dex. Whatever shape
the data takes after VG-005, this lookup should not repeat per item.

## Acceptance Criteria

- The roster lookup for the option list runs once per data change, not once
  per item.
- The held-item select still lists every item it lists today.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/components/HeldItemSelect.test.tsx` passes.
