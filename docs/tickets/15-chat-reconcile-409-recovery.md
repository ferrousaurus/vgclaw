---
id: VG-015
name: "Recover chats that deadlock at 409 on tool-call-id drift"
description: "reconcileChatHistory returns null on any message-id mismatch, which can permanently 409 a chat if a persisted tool-call-only assistant message's call ids don't match what the client re-mints after an error retry."
category: functionality
severity: medium
priority: 6
urgency: 5
effort: M
status: defined
files:
  - src/lib/chats/history.ts:55-61
  - src/routes/api/chat.ts:70-78
related: [VG-045]
dependencies: []
---

## Problem

`reconcileChatHistory` bails to `null` (HTTP 409 `chat_changed_reload_required`) on any id misalignment between stored and submitted history. The self-healing path works for empty assistant messages (dropped by the SDK round-trip), but an assistant message carrying only tool-call parts survives the round-trip; if the server persisted one mid-run and the client re-mints call ids after an error retry, every subsequent send returns 409 with no pruning mechanism — the merge logic never runs again. The existing tests cover the happy reconcile paths, not error-id drift.

## Evidence

- `src/lib/chats/history.ts:11` — `if (!history.every((message, index) => submitted[index]?.id === message.id)) return null;`.

## Resolution

On id mismatch, reconcile on the common id prefix (or prune trailing unmatched non-user messages) instead of returning null, so the chat self-heals on the next send rather than deadlocking.

## Verification

- Unit test: stored history with a trailing tool-call-only assistant message whose ids differ from the submitted list; assert the next send succeeds and the stored history converges.
