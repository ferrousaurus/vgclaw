---
id: VG-035
name: "Fix the stale repository-state paragraph in docs/ui-elements.md"
description: "The doc's closing paragraph describes a Panel.tsx that does not exist, a path that is wrong, and a home page it does not render — beyond the Panel reference AGENTS.md already flags."
category: ui-ux
severity: low
priority: 2
urgency: 2
effort: S
status: completed
files:
  - docs/ui-elements.md:171
related: []
dependencies: []
---

## Problem

Verified: `src/components/common/` contains only `HomePage.module.css` (no `Panel.tsx`, no `Panel.module.css`), and `src/pages/index.tsx` re-exports `HomePage` from `src/routes/index.tsx`. The doc's "repository state" paragraph is wrong in three places (path, component, rendered page). The rest of the doc is pure Emerald reference material with no other code claims.

## Resolution

Delete or rewrite the final paragraph to describe the actual home page, and remove the obsolete Panel framing (or delete the paragraph entirely if the Emerald reference material stands alone).

## Verification

- Re-check every path and component named in the rewritten paragraph against the tree.
