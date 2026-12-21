---
name: vgclaw-chat-streaming
description: Invariants of the VGClaw chat pipeline — SSE streaming from /api/chat, per-chunk transcript persistence, revision CAS on chat saves, and history reconciliation. Use when a ticket or plan touches src/routes/api/chat.ts, src/lib/chats/*, or chat streaming behavior in the UI.
---

# VGClaw Chat Streaming Invariants

The pipeline: `/api/chat` (SSE generator) → `src/lib/chats/stream.ts` (persistence callbacks) → `src/lib/chats/storage.ts` (Postgres transcript, whole-row rewrites) → `src/lib/chats/history.ts` (reconcile on load). Chat saves carry revision CAS; the client renders in `src/components/chat/*`.

Ground every plan that touches this pipeline in these invariants:

1. **The stream promises survival.** Every delivered chunk is persisted server-side, so leaving mid-stream must be safe and the transcript must survive (VG-026). A plan that traps the user during streaming is working against the design.
2. **A failed save must be diagnosable.** A revision conflict or approval revocation mid-stream must reach the client as a structured error, not a torn response with partial text and no signal (VG-045).
3. **The row stays self-consistent.** Each save rewrites the whole conversation row, and today that happens per streamed chunk (VG-004). Any new write path must keep the stored transcript internally consistent, and batch or throttle — per-chunk full-row writes are the known cost center.
4. **Reconcile must not dead-end.** Re-minted tool-call ids can drift from what was persisted; a mismatch must not permanently 409 a chat (VG-015). Do not "fix" reconcile by silently dropping messages.
5. **CAS failures are recoverable.** A 409 from revision comparison is a contract with the client, not an error to swallow. Teams do not have this yet (VG-043); do not weaken chats' CAS while adding it there.

## Rules

- Stream-shape changes (new event or error frames) are contract changes: the client parser, the persistence callback, and the plan land together.
- Run the focused suites `src/lib/chats/stream.test.ts` and `src/lib/chats/history.test.ts` (with `--tsconfig tsconfig.app.json`), plus `pnpm build` — SSE generator types break silently.
