---
id: VG-034
name: "Calm screen-reader stream announcements and the mobile layout pop"
description: "The chat log's aria-live region announces every streamed delta, repeatedly interrupting screen-reader users; separately, useMediaQuery's post-hydration default makes phones render the desktop advisor layout first, then swap to the FAB."
category: ui-ux
severity: low
priority: 3
urgency: 3
effort: S
status: completed
files:
  - src/components/chat/index.tsx:110-117
  - src/routes/teams/$teamId.tsx:183-184
related: [VG-023, VG-031]
dependencies: []
---

## Problem

1. `role="log"` with `aria-live="polite"` and `aria-relevant="additions text"` announces partial sentences per delta; the "Replying..." status (index.tsx:227) already carries the signal.
2. `useMediaQuery("(max-width: 1120px)", false)` starts `false` on phones until the query resolves after hydration: the wide chat `<aside>` paints, then swaps to FAB + Dialog — a visible pop, with `aria-expanded`/focus refs changing under the user.

## Resolution

1. Set `aria-busy="true"` on the log while `isLoading` (or drop `aria-live` during streaming) and let the status line announce.
2. Render both branches with CSS media-query visibility as the source of truth, or gate the shell on a `mounted` flag so the first mobile paint is already mobile.

## Verification

- With a screen reader, start a stream: confirm one "Replying..." announcement instead of per-token chatter.
- Reload the team page on a phone-width viewport: confirm no layout swap is visible.
