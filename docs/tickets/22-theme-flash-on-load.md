---
id: VG-022
name: "Eliminate the flash of wrong theme on load"
description: "data-theme is applied only after hydration and the persisted theme only arrives after an async query, so every non-default-theme user sees Emerald paint first, then a full re-theme and font swap."
category: ui-ux
severity: high
priority: 8
urgency: 7
effort: M
status: in-progress
files:
  - src/components/utils/ThemeProvider.tsx:119-135
  - src/lib/theme/server.ts:32-34
  - src/styles/themes.css:1-2
related: [VG-026]
dependencies: []
---

## Problem

`data-theme` is set in a post-hydration effect, and `persistedTheme` is only known after the `getThemePreference` query succeeds (staleTime 5 min, `refetchOnWindowFocus: false`). SSR HTML carries no `data-theme`, so `:root` defaults to Emerald. A red-blue user gets Emerald on every load, then a swap; combined with VG-026, a transient load error strands them on Emerald for the session.

## Evidence

- `src/components/utils/ThemeProvider.tsx:131-135` — `useEffect(() => { document.documentElement.setAttribute("data-theme", activeTheme); }, [activeTheme])`.
- `src/components/utils/ThemeProvider.tsx:119-120` — persisted theme gated on `themeQuery.isSuccess`.

## Resolution

Persist the theme in a cookie, set `data-theme` during SSR from that cookie (read it in the root loader via the server-side `getThemePreference` machinery), and feed the same value into `createTheme` so the first client render matches.

## Verification

- Set a red-blue account, hard-reload, and confirm the first paint is already red-blue (no swap visible; check with a paint screenshot or CSS transition disabled).

## Pending verification

- **Developer runtime check pending:** Automated plan checks passed on 2026-12-21. The browser check needs a running dev server and a signed-in red-blue account. Sign in with a red-blue account and hard-reload to confirm the first paint is red-blue. Also check that `vgclaw_theme` is set after saving a theme and after a signed-in load. Check that a red-blue account saved before this ticket becomes flash-free from its next visit onward.
