---
ticket: VG-004
title: "Throttle chat transcript persistence to stop per-token DB writes"
---

## Goal

`persistChatStream` writes at most once per 500 ms window, with a guaranteed
final flush that completes before the RUN_FINISHED chunk is delivered;
`saveOwnedTeamChat` collapses to a single CAS UPDATE with no pre-SELECT;
save failures still throw exactly as today. Mirrors the approved spec
`docs/specs/VG-004-throttled-transcript-persistence.md`.

## Current behavior

Carried from the spec, verified 2026-12-21: every changed chunk saves
(`src/lib/chats/stream.ts:4-24`; save at :19, yield at :22, RUN_FINISHED
comment at :17-18); each save is a read-then-write
(`src/lib/chats/storage.ts:153-199`); the route's persist wiring sits at
`src/routes/api/chat.ts:150-160` and :197-210 (the ticket's `:118-133`
citation predates the VG-001 merge); save failures throw through the
generator (`docs/tickets/45-structured-stream-save-errors.md:24-25`).

## Implementation steps

1. **Throttle inside `persistChatStream`** (`src/lib/chats/stream.ts:4-24`).
   Add an optional injected clock (`now: () => number = () => Date.now()` —
   additive, so existing callers are unaffected). Track the last write time
   and a pending transcript. On a changed chunk: if at least 500 ms has
   elapsed since the last write, save now; otherwise mark the transcript
   pending. Part and tool boundary chunks are flush points that save only
   when the window has elapsed — they never bypass it. Before yielding the
   RUN_FINISHED chunk, and after the loop ends, flush any pending
   transcript: the await-before-yield discipline at :19-22 must hold for
   every save that does happen, preserving the documented ordering at :17-18.
2. **Collapse `saveOwnedTeamChat` to one CAS UPDATE**
   (`src/lib/chats/storage.ts:153-199`). Drop the pre-SELECT. Run a single
   UPDATE whose WHERE enforces ownership (the `exists(isOwnedTeamQuery)`
   clause) and the expected revision, returning the updated row — or null
   on no match, exactly the contract today's callers rely on.
3. **No failure-behavior change.** The save callback in
   `src/routes/api/chat.ts:197-210` still throws on null; nothing in this
   lane touches how save failures reach the client (VG-045 owns that).
4. **Tests.** A new instrumented test proves the throttle: a synthetic
   stream with many changed chunks and a fake clock asserts at most one
   write per 500 ms window, one final flush, and the RUN_FINISHED chunk
   delivered only after the final flush. A focused CAS test proves a
   conflicting revision returns null on the collapsed path. The plan's
   executor picks the files — extend `src/lib/chats/stream.test.ts` or add
   a `storage.test.ts`; if a test imports `src/lib/chats/storage.ts` (which
   reaches the db client and varlock ENV), reuse the env-seeding approach
   already in `src/lib/redis/client.test.ts` rather than inventing a new
   one (the shared fix is VG-050's).
5. **Status flips and completion log** per vgclaw-executing-plan.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts <new or extended test files>`
  — the `--tsconfig` flag is mandatory.
- `pnpm lint` — source changed.
- `pnpm build` — pipeline files change and SSE generator types break
  silently (vgclaw-chat-streaming); supply non-secret placeholder values
  for the six required env vars.
- `pnpm exec oxfmt <changed files>`.

## Rollback and risks

- **Revert** is restoring `src/lib/chats/stream.ts` and
  `src/lib/chats/storage.ts` and deleting the new tests. No schema, no
  migrations.
- **The stated invariant trade:** mid-stream persistence relaxes from
  per-chunk to at most 500 ms behind delivery — deliberate, recorded in the
  spec, and the reason this ticket exists.
- **VG-045 builds on this lane:** its structured error envelope wraps the
  throws this throttle keeps. Landing this first is the lane order.
- **Follow-ups:** none folded in; discoveries become new `grooming`
  tickets.
