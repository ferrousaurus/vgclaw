---
id: VG-004
name: "Throttle chat transcript persistence to stop per-token DB writes"
description: "persistChatStream saves the full transcript to Postgres on every streamed chunk. A single reply costs hundreds to thousands of UPDATEs, each re-serializing the whole conversation, and adds latency before every delivered SSE chunk."
category: performance
severity: high
priority: 9
urgency: 7
effort: M
status: completed
files:
  - src/lib/chats/stream.ts:15-21
  - src/lib/chats/storage.ts:153-199
  - src/routes/api/chat.ts:118-133
related: [VG-001, VG-045, VG-030]
dependencies: []
---

## Problem

Stream chunks are per-token deltas, and each delta changes the transcript, so the `transcript !== savedTranscript` check passes on nearly every chunk. Each save is a `JSON.stringify` of the entire message array plus `saveOwnedTeamChat`: a SELECT with two joins, then an UPDATE with a third join. Cost is quadratic in history length; under concurrent chats this is a write-amplification storm on the small Postgres pool. The inline `await` also serializes storage before yielding each chunk, adding per-chunk latency.

## Evidence

- `src/lib/chats/stream.ts:12-22` — process chunk, stringify, save when changed, then yield.
- `src/lib/chats/storage.ts:153-199` — read-then-write with repeated authorization joins per save.

## Resolution

Coalesce saves: persist at most every ~500 ms (or only at part/tool boundaries), always with a final flush at stream end. Preserve the documented guarantee that `RUN_FINISHED` must not reach the browser before storage. When doing so, also collapse the read-then-write into the single CAS `UPDATE` (the `exists(isOwnedTeamQuery)` clause already enforces ownership), dropping the pre-SELECT.

## Verification

- Instrument the save callback in a test stream and assert at most one write per 500 ms window plus one final flush.
- Confirm `RUN_FINISHED` ordering is still covered by the existing `stream.test.ts` suite.
