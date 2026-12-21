---
id: VG-025
name: "Add themed route-level error and not-found boundaries"
description: "No route defines errorComponent or notFoundComponent, so a render-time throw escapes the themed UI to TanStack's generic fallback. JSON.parse in TeamChats' render is a live throw path, and invalid team ids get the generic not-found instead of the app's styling."
category: ui-ux
severity: high
priority: 7
urgency: 5
effort: M
status: defined
files:
  - src/routes/__root.tsx:9-28
  - src/components/chat/TeamChats.tsx:35
  - src/routes/teams/$teamId.tsx:921-925
related: [VG-015]
dependencies: []
---

## Problem

Pages handle _query_ errors carefully, but any render-time exception lands on the router's default fallback: no header, no theme, no way back except the browser button. Verified live throw path: `TeamChats.tsx:35` runs `JSON.parse(chat.messagesJson)` inside `useMemo` during render — malformed cached JSON throws synchronously. A non-UUID `/teams/{anything}` URL likewise renders the generic not-found rather than the app's "ACCESS DENIED"-style UI.

## Evidence

- `src/routes/__root.tsx:9-28` — root route defines only `head` and `component`.
- `src/components/chat/TeamChats.tsx:35` — `JSON.parse(chat.messagesJson)` in render.

## Resolution

1. Add a themed `errorComponent` to the root route (Game-Boy shell, friendly message, retry/reload action, and a link back to `/teams`).
2. Add a `notFoundComponent` to `/teams/$teamId` styled like the existing "ACCESS DENIED" dialogue.
3. Move the `JSON.parse` behind an error boundary or parse defensively (null on failure with a visible "chat could not be loaded" state).

## Verification

- Temporarily throw in a team-page child during dev: confirm the themed boundary renders.
- Visit `/teams/not-a-uuid` and confirm the themed not-found appears.
