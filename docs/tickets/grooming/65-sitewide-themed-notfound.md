---
id: VG-065
name: "Theme the not-found screen for URLs that match no route"
description: "No route declares errorComponent or notFoundComponent and no route calls notFound(), so a URL that matches no route renders TanStack Router's default fallback — no header, no theme, no way back. VG-025 may cover this if its review puts the notFoundComponent on the root route; this ticket keeps the gap visible until that decision lands."
category: ui-ux
severity: low
priority: 3
urgency: 2
effort: S
status: grooming
files:
  - src/routes/__root.tsx:10-30
  - src/components/utils/Root.tsx:174-205
related: [VG-025]
dependencies: []
---

## Description

The root route defines only a `loader`, `head`, and `component` (`src/routes/__root.tsx:10-30`), and a grep on 2026-12-22 found no `errorComponent`, `notFoundComponent`, or `notFound()` call anywhere under `src/`. A URL that matches no route therefore lands on the router's default fallback: no app shell, no Emerald styling, no link back.

VG-025 adds themed boundaries, and its spec leaves one decision open: whether the `notFoundComponent` goes on the root route or on `/teams/$teamId` (`docs/specs/VG-025-route-error-and-notfound-boundaries.md:24-25`). If the review chooses the root route, unmatched URLs are covered and this ticket is superseded.

## Acceptance Criteria

- **Unmatched URLs get the app's look.** Visiting a URL that matches no route (for example `/no-such-page`) shows a not-found screen in the Emerald styling with a link back to `/teams`.
- **The screen reuses existing patterns.** It builds on the themed dialogue classes; the account-status screen (`src/components/utils/Root.tsx:174-205`) is the full-page reference.
- **Supersession is recorded, not assumed.** If VG-025's `notFoundComponent` lands on the root route first, link both tickets through `related` and tell the developer.
