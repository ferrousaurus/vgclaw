---
id: VG-026
name: "Keep Back usable while the advisor streams"
description: "Back is force-disabled during streaming and the only escape is Stop-then-Back. If the SSE stream stalls, the user is trapped in the chat detail view — even though navigating away is safe because the server persists every delivered chunk."
category: ui-ux
severity: high
priority: 7
urgency: 6
effort: S
status: completed
files:
  - src/components/chat/TeamChats.tsx:92-99
related: [VG-022, VG-045]
dependencies: []
---

## Problem

`disabled={isLoading}` on the Back button plus a wait hint makes an unresponsive stream a trap. The ChatSession contract documents that the server persists every delivered chunk before the browser sees it, so leaving mid-stream does not lose content; the disablement is stricter than the data model requires.

## Resolution

Keep Back enabled during streaming and auto-Stop the in-flight run on navigation (the `stop` from `useChatSession` already exists), or keep Stop-first but make the hint state that content is already saved.

## Verification

- Navigate back mid-stream: confirm the run is stopped, the partial transcript is preserved on reopen, and no error is shown.
