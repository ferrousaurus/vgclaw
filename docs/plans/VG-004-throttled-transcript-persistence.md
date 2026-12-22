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
generator (`docs/tickets/defined/45-structured-stream-save-errors.md:24-25`).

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

## Completion log

Executed 2026-12-21 on branch `VG-004-throttled-transcript-persistence`.

### What changed

- Updated `src/lib/chats/stream.ts`. `persistChatStream` now accepts an optional injected clock (`now: () => number = () => Date.now()`) and saves changed transcripts at most once per 500 ms window. A changed chunk inside the window becomes pending instead of saving. Part and tool boundary chunks flush a pending transcript only when the window has elapsed. The pending transcript is always flushed before yielding `RUN_FINISHED` and in a `finally` when the stream ends or the consumer stops early. Every save still awaits before its chunk is yielded, so storage still completes before `RUN_FINISHED` reaches the browser.
- Updated `src/lib/chats/storage.ts`. `saveOwnedTeamChat` drops the pre-SELECT and runs one CAS `UPDATE`. Its WHERE clause enforces the chat id, team id, expected revision, and the `exists(isOwnedTeamQuery)` ownership check. It returns the updated row or `null` when no row matches. The `updatedAt` monotonic bump remains in SQL with `greatest(now()::timestamp, updated_at + interval '1 millisecond')`.
- Updated `src/lib/chats/stream.test.ts`. Two old per-chunk persistence assertions now check persistence at the final flush before `RUN_FINISHED`, matching the throttle's stated invariant change. A new instrumented test uses a fake clock and synthetic stream to assert at most one write per 500 ms window, boundary chunks never bypass the window, a boundary flushes once the window has elapsed, and the final flush completes before `RUN_FINISHED` is delivered.
- Added `src/lib/chats/storage.test.ts`. It proves a conflicting revision returns `null` from one CAS `UPDATE`. It seeds the varlock environment the same way as `src/lib/redis/client.test.ts` and stubs the pool's query method so the test does not need a running Postgres.
- Updated the ticket status in `docs/tickets/accepted/04-throttled-transcript-persistence.md` from `defined` to `in-progress`, then to `completed`.
- No save-failure behavior changed: the callback in `src/routes/api/chat.ts` still throws on `null`.

### Deviations

- The plan said to extend `stream.test.ts` or add `storage.test.ts`. I did both: the throttle test extends `stream.test.ts`, and the CAS test is a new `storage.test.ts`.
- The CAS test stubs `db.$client.query` to return zero rows. This exercises the collapsed single-query path and the conflicting-revision `null` contract without a live database. It reuses the existing varlock env-seeding pattern from `client.test.ts`; the shared test environment remains VG-050's job.

### Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts src/lib/chats/storage.test.ts` — exit 0; 12 tests passed, 0 failed.
- `pnpm lint` — exit 0.
- `pnpm build` with non-secret placeholder values for `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET` — exit 0. The first run exited 1 on enum literal types in the new boundary set and test fixture; the types were fixed in the lane and the build re-ran with exit 0.
- `pnpm exec oxfmt src/lib/chats/stream.ts src/lib/chats/stream.test.ts src/lib/chats/storage.ts src/lib/chats/storage.test.ts docs/tickets/accepted/04-throttled-transcript-persistence.md docs/plans/VG-004-throttled-transcript-persistence.md` — exit 0.
