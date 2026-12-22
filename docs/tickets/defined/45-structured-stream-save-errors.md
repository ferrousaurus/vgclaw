---
id: VG-045
name: "Emit a structured error when stream persistence fails"
description: "A revision conflict or approval revocation mid-stream makes the save callback throw inside the SSE generator, tearing down the response mid-frame with no RUN_ERROR — the client shows partial assistant text and a generic error with no diagnosable signal."
category: functionality
severity: low
priority: 4
urgency: 4
effort: M
status: defined
files:
  - src/lib/chats/stream.ts:19-22
  - src/routes/api/chat.ts:118-133
related: [VG-004, VG-015, VG-026]
dependencies: []
---

## Problem

`persistChatStream` awaits `save(messages)` before yielding each changed chunk. When `saveOwnedTeamChat` returns null (revision conflict, or approval revoked mid-stream), the callback throws; the exception propagates out of the generator and kills the SSE connection mid-frame, bypassing `toServerSentEventsResponse`'s normal framing. The client's `onError` machinery sees a broken connection, not the curated message the server constructed ("This chat changed or is no longer available."). Content is not lost — reopening converges on server truth — but the failure is invisible and non-actionable.

## Evidence

- `src/lib/chats/stream.ts:16-22` — `await save(messages)` inside the loop, throwing through the generator.
- `src/routes/api/chat.ts:127-131` — the thrown Error with its curated message that the client never sees as a structured event.

## Resolution

Convert save failures into a structured error chunk (RUN_ERROR-shaped, carrying the curated message) before ending the stream cleanly, instead of throwing through the generator.

## Verification

- Force a revision conflict mid-stream (second writer): confirm the client receives a structured error event with the message, rather than an opaque connection drop, and that reopening shows the converged history.
