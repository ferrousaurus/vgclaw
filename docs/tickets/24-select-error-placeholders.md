---
id: VG-024
name: "Replace raw Error text in select placeholders with friendly copy"
description: "Four select components paste stringified Error objects into user-visible placeholders, so users see text like 'Error: TypeError: Failed to fetch' in dropdowns. For the species affected by VG-003, the error is permanent."
category: ui-ux
severity: high
priority: 8
urgency: 8
effort: S
status: completed
files:
  - src/components/PokemonAbilitySelect.tsx:53
  - src/components/PokemonMoveSelect.tsx:58
  - src/components/HeldItemSelect.tsx:52
  - src/components/PokemonSelect.tsx:21
related: [VG-003]
dependencies: []
---

## Problem

```tsx
<Select {...props} data={[]} placeholder={`Error: ${error}`} />
```

Interpolating an `Error` renders its full stringified internals. These queries have no retry config and no refetch affordance while failed, so the only recovery is a full page reload. Combined with VG-003, the move/ability selects for punctuation-named species show this permanently.

## Resolution

Replace with a fixed friendly message ("Couldn't load options — tap to retry") and make the failed select interactive: clicking it refetches the query.

## Verification

- Block the PokeAPI request in devtools, open a slot's move select, and confirm the friendly message and retry behavior; unblock and confirm options load.
