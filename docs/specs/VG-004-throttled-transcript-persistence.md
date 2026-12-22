---
kind: spec
ticket: VG-004
verified: 2026-12-21
---

# Throttle chat transcript persistence to stop per-token DB writes

**Purpose:** define what VG-004 changes in the stream persistence path —
the save throttle and the single-UPDATE collapse — for review before the
plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-004's plan and executes it. **Verified:** 2026-12-21.

## Current behavior

- **Every changed chunk saves.** `persistChatStream` processes each chunk,
  stringifies the transcript, and awaits a save whenever it changed, before
  yielding (`src/lib/chats/stream.ts:4-24`; save at :19, yield at :22, with
  the RUN_FINISHED-ordering comment at :17-18). Chunks are per-token deltas,
  so nearly every chunk saves.
- **Each save is a read-then-write.** `saveOwnedTeamChat` runs a SELECT
  with two joins, then an UPDATE with a third (`src/lib/chats/storage.ts:153-199`)
  — cost quadratic in history length, a write-amplification storm on the
  small Postgres pool (`docs/tickets/accepted/04-throttled-transcript-persistence.md:21`).
- **Citation drift.** The ticket cited `src/routes/api/chat.ts:118-133` for
  the persist wiring; VG-001's accepted merge moved the pre-save to
  :150-160 and the persist wiring to :197-210.
- **Save failures still throw through the generator.** That is VG-045's
  problem to convert into a structured error (`docs/tickets/defined/45-structured-stream-save-errors.md:20,24-25`)
  — no lane has changed it.

## Required end state

Mirrors `docs/tickets/accepted/04-throttled-transcript-persistence.md:28-36`,
resolving the §11 open point in `docs/specs/00-priority-9-plus.md`:

- **Time-coalesced saves.** At most one write per 500 ms window during a
  stream, plus one guaranteed final flush at stream end. Part and tool
  boundaries are natural flush points but never bypass the window — a
  boundary triggers a flush only when the window has elapsed; otherwise it
  rides the next window or the final flush (proposal, §11).
- **RUN_FINISHED ordering preserved.** The final flush completes before the
  RUN_FINISHED chunk reaches the browser — the documented guarantee
  (`src/lib/chats/stream.ts:17-18`).
- **Single CAS UPDATE.** The read-then-write in `saveOwnedTeamChat`
  collapses to one UPDATE whose WHERE clause enforces ownership and revision
  (the `exists(isOwnedTeamQuery)` clause already enforces ownership,
  `docs/tickets/accepted/04-throttled-transcript-persistence.md:30`), dropping the
  pre-SELECT.
- **Save-failure propagation unchanged.** A failed save still throws
  through the generator exactly as today. VG-045 — later in this lane's
  queue — converts that throw into a structured error; this ticket must not
  pre-empt it.

## Constraints

- **vgclaw-chat-streaming invariants.** The stream still promises
  survival: every delivered chunk is persisted, now within 500 ms plus the
  final flush instead of per-chunk. The row stays self-consistent: each
  write is still the whole conversation row. A failed save remains
  diagnosable through today's throw.
- **One deliberate invariant change, stated.** Today's inline await
  serializes storage before every delivered chunk; the throttle removes
  that per-chunk latency. Mid-stream persistence timing relaxes from
  per-chunk to at most 500 ms behind delivery — the trade this ticket
  exists to make.
- **One ticket, one problem.** VG-001's caps are landed; VG-045's
  structured error envelope and VG-030's ack/save-status wiring are
  separate tickets (`docs/tickets/defined/30-suggestion-ack-tied-to-save-status.md:24-25`).
- **No schema changes**, no migrations.

## Verification

Mirrors `docs/tickets/accepted/04-throttled-transcript-persistence.md:33-36` and
`docs/specs/00-priority-9-plus.md` §8:

- **New instrumented test.** A synthetic stream with many changed chunks
  and a final chunk asserts at most one write per 500 ms window plus one
  final flush. The plan picks the clock — fake timers or an injected
  `now()`.
- **CAS rejection covered.** A focused test proves the collapsed
  single-UPDATE path still rejects a conflicting revision (returns null,
  feeding today's unchanged throw behavior). The plan picks the file —
  there is no `storage.test.ts` today.
- **Existing suites.** `src/lib/chats/stream.test.ts` (RUN_FINISHED
  ordering and save behavior) and `src/lib/chats/history.test.ts`.
- **Build.** `pnpm build` — pipeline files change and SSE generator types
  break silently (vgclaw-chat-streaming); supply non-secret placeholder
  values for the six required env vars.
- **Lint and format.** `pnpm lint`; `pnpm exec oxfmt <changed files>`.
