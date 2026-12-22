---
id: VG-029
name: "Set per-route document titles"
description: "Every route shows the static title 'VGClaw', so browser history for multiple teams reads 'VGClaw / VGClaw / VGClaw' and screen-reader users get no route context."
category: ui-ux
severity: medium
priority: 4
urgency: 3
effort: S
status: completed
files:
  - src/routes/__root.tsx:22-24
  - index.html:7
related: []
dependencies: []
---

## Problem

Only the root route sets `title: "VGClaw"`; no route overrides it, and `index.html` says "vgclaw" (inconsistent casing as a bonus).

## Resolution

Add per-route `head()` titles: "Teams · VGClaw" for the index, "${teamName} · VGClaw" for the team editor (the name is available via the loader's queryClient read), and align the `index.html` fallback title.

## Verification

- Visit each route and check `document.title`; open history and confirm entries are distinguishable.
