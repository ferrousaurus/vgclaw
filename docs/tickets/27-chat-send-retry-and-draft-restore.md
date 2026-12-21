---
id: VG-027
name: "Add retry and draft restore for failed chat sends, plus message copy"
description: "A failed send shows advice but no Retry button, and the typed message is cleared before the response so it vanishes on failure. Assistant messages also have no copy affordance for extracting moveset comparisons."
category: ui-ux
severity: medium
priority: 6
urgency: 6
effort: M
status: defined
files:
  - src/components/chat/index.tsx:256-262
  - src/components/chat/index.tsx:281
  - src/components/chat/index.tsx:149-154
related: [VG-023, VG-026]
dependencies: []
---

## Problem

The form clears the input on submit (`setInput("")` before any response), and the error block renders static advice text only. There is no re-send path and the draft is gone. Assistant text renders via react-markdown with no per-message copy control, so moving a suggested moveset into notes or a Showdown export is manual selection.

## Resolution

1. Keep the failed draft: restore the input text when a send errors (or clear only on success).
2. Add a Retry button to the error block that re-sends the last user message.
3. Add a copy-to-clipboard affordance per assistant message (the export modal's clipboard pattern in `$teamId.tsx` is a reusable in-repo reference).

## Verification

- Fail a send (offline the request in devtools): confirm the draft is back in the input and Retry re-sends once reconnected.
- Copy an assistant message and confirm clipboard contents match.
