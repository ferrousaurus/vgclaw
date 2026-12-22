---
ticket: VG-006
title: "Cap chat request payloads and stored transcript size"
---

## Goal

When this plan is done, the chat route rejects oversized request bodies and
over-count message or part payloads with a clean 400 before any model call
or database write, and `saveOwnedTeamChat` trims the oldest transcript
content beyond a fixed cap instead of ever failing a save on size.

## Current behavior

- **The parse rejects only malformed input.** `loadChatRequest` wraps
  `chatParamsFromRequest` in a try/catch whose only reaction is a 400
  `invalid_chat_request` (`src/routes/api/chat.ts:85-90`). Nothing measures
  the body, the message count, or the parts per message.
- **No size cap exists anywhere in the chat path.** Grep verified
  2026-12-22: the only byte-size guards in `src/` sit on other surfaces —
  the HTTP cache (`src/lib/http-cache.ts:157`) and the advisor data tools
  (`src/lib/teams/advisor-tools/http-bounds.ts:13-31`).
- **The non-persisted path sends the client's full history straight to the
  model.** A request with no `teamChat` reference passes `params.messages`
  unmodified into the generation call (`src/routes/api/chat.ts:172-175`,
  the ternary at :174).
- **The persisted transcript row has no ceiling.** `team_chat.messages` is
  `jsonb("messages").$type<UIMessage[]>().notNull().default([])`
  (`src/lib/db/schema.ts:148-165`, the column at :156).
- **Every save rewrites the whole row.** `saveOwnedTeamChat` is a single
  CAS `UPDATE` that stores the full `messages` array
  (`src/lib/chats/storage.ts:167-211`, the write at :186-193, the
  revision/ownership WHERE clause at :194-201). It runs once before
  generation (`src/routes/api/chat.ts:143-152`) and once per persisted
  chunk during the stream (`src/routes/api/chat.ts:205-220`, wiring
  `persistChatStream`, `src/lib/chats/stream.ts:29-34`).
- **The caps that exist today are rate, spend, and concurrency only**
  (VG-001's landed work): the route checks them before parsing
  (`src/routes/api/chat.ts:238-260`), and the values are per-user database
  fields (`src/lib/account-access.ts:36-38`). The chats module's one size
  cap is the exported title constant (`src/lib/chats/storage.ts:8-9`).

## Implementation steps

**Decisions this plan commits (the developer can veto any of them at plan
review):**

- **Cap numbers** (the spec delegated these here): `MAX_CHAT_BODY_BYTES =
  1_000_000`, `MAX_CHAT_MESSAGES = 200`, `MAX_CHAT_PARTS_PER_MESSAGE =
  50`, `MAX_CHAT_TRANSCRIPT_BYTES = 524_288` — grounding per constant in
  steps 1 and 3.
- **Trim–reconcile coupling** (recorded open in both specs, resolved
  minimally here): after a trim, the running tab's next send returns 409
  `chat_changed_reload_required` and recovers on reload — today's
  team-chat notice already tells users to reopen, and VG-063 tracks the
  dedicated client prompt. VG-015 stays common-prefix reconcile within
  its own spec scope; it changes nothing here.
- **Reject, not trim, at the request boundary; trim, not reject, at the
  save boundary** — the spec's committed decisions, restated in steps 2
  and 3.

1. **Create the request-cap module.** New file
   `src/lib/chats/request-caps.ts`:
   - `MAX_CHAT_BODY_BYTES = 1_000_000` — twice the proposed transcript
     cap, under the repo's largest existing bound, the 2 MB advisor
     metagame limit (`src/lib/teams/advisor-tools/http-bounds.ts:1`).
   - `MAX_CHAT_MESSAGES = 200` — generous for a chat transcript, and it
     bounds the per-save stringify plus the whole-row CAS `UPDATE` whose
     cost motivated VG-004.
   - `MAX_CHAT_PARTS_PER_MESSAGE = 50` — an advisor turn produces a
     handful of parts (text, tool call, tool result); 50 leaves ample
     headroom.
   - A pure helper, `chatRequestCapBreach(bodyBytes, messages)`, that
     returns `"body"`, `"messages"`, `"parts"`, or `null`, so `node:test`
     can cover every branch without building a `Request`.
   Why: the spec commits caps to exported module constants
   (`src/lib/chats/storage.ts:8-9` precedent) and requires testable
   units.
2. **Wire the caps into `loadChatRequest`** (`src/routes/api/chat.ts:81-112`):
   - Read the raw body once (`await request.text()`) — a request body can
     be read only once, and `chatParamsFromRequest` consumes the Request
     (`src/routes/api/chat.ts:87`) — measure its UTF-8 byte length, and
     run the breach check on the body bytes.
   - Parse through a `Request` reconstructed from the same text and
     headers, then run the breach check again on the parsed
     `params.messages` counts (the round-trip at
     `src/routes/api/chat.ts:123-125`).
   - Any breach returns `jsonError(400, "chat_request_too_large")`
     before the ownership query (`src/routes/api/chat.ts:104-106`) and
     before any generation. Rejections stay pre-stream JSON via the
     `jsonError` family (`src/lib/http-error.ts:1-8`), and a 400 after
     the stream lease is acquired still releases it through the
     handler's `finally` (`src/routes/api/chat.ts:234-253`, release at
     :280-284).
   Why: the spec requires a clean 400 before any model call or database
   write; measuring the actual body rather than only `Content-Length`
   also caps chunked requests.
3. **Add the transcript cap and trim to `src/lib/chats/storage.ts`:**
   - `MAX_CHAT_TRANSCRIPT_BYTES = 524_288` — twice the 256 KB PokeAPI
     tool bound and a quarter of the 2 MB metagame bound
     (`src/lib/teams/advisor-tools/http-bounds.ts:1-2`); keeps the
     per-500 ms stringify and the whole-row jsonb rewrite cheap
     (`src/lib/chats/stream.ts:29-34`).
   - `trimTeamChatTranscript(messages)`: drop oldest whole messages while
     the serialized transcript exceeds the cap, always keeping the newest
     message.
   - Apply inside `saveOwnedTeamChat` (`src/lib/chats/storage.ts:167-211`):
     derive the title from the untrimmed array (the title comes from the
     first user text, `src/lib/chats/storage.ts:37-53`, computed at :189 —
     the spec's title-stability constraint) and store the trimmed array at
     :190. The CAS WHERE clause (:194-201), the revision advance, and the
     return contract stay untouched; a trimmed save still returns the
     stored (trimmed) record.
   Why: the spec's trim-not-reject decision — a reject would throw through
   the stream save callback (`src/routes/api/chat.ts:215-217`), tear down
   the SSE response, and 409 every later send of a full chat
   (`src/routes/api/chat.ts:153-155`) with no recovery that ever shrinks
   the row. State the coupling here too: once a trim lands, the running
   tab's stored history is a suffix of what it submits, and reconcile
   aligns prefixes only (`src/lib/chats/history.ts:11-13`) — the tab's
   next send 409s and recovers on reload (decision above; VG-063).
4. **Tests.**
   - New `src/lib/chats/request-caps.test.ts`: each breach kind, the
     under-cap pass, and byte-level measurement (multi-byte characters
     count at their encoded size).
   - Extend `src/lib/chats/storage.test.ts`: an over-cap save trims the
     oldest messages, returns the trimmed stored record, and advances the
     revision; an under-cap save is untouched; the title survives a trim;
     the existing CAS and ownership rejection tests keep passing
     (`src/lib/chats/storage.test.ts:20-60`, `:85-129`).
   - No step touches `src/lib/db/schema.ts` — no schema change, no
     migration.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/request-caps.test.ts src/lib/chats/storage.test.ts src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — the route and pipeline files change, and SSE generator
  types break silently.
- Runtime checks (developer-run; needs the Aspire stack per `AGENTS.md`),
  mirroring the spec's Verification:
  - Ticket :35. Run `pnpm dev`, and as an approved test account POST an
    oversized history to `/api/chat` (a body past `MAX_CHAT_BODY_BYTES`,
    with many large messages). Confirm a clean HTTP 400 JSON error
    (`{"error":"chat_request_too_large"}`) and no model call (no spend
    recorded for the request).
  - Ticket :36. Continue one team chat past `MAX_CHAT_TRANSCRIPT_BYTES`.
    Confirm replies keep streaming with no HTTP 500, and the stored row
    stays under the cap — for example
    `select length(messages::text) from team_chat where id = '<chat id>';`
    against the dev database.

## Rollback and risks

- **What could go wrong.** Caps set too tight trim live conversations,
  and each trim 409s the running tab until reload — the committed
  recovery signal, with VG-063 tracking the dedicated prompt. A single
  message larger than the transcript cap keeps the row over cap until the
  conversation moves past it, because the trim always keeps the newest
  message. Measuring the body with `request.text()` buffers each request
  body once; the cap bounds how large that buffer gets.
- **What to revert.** The change is additive and single-lane: revert
  `src/lib/chats/request-caps.ts`, the `loadChatRequest` wiring in
  `src/routes/api/chat.ts`, and the trim block in
  `src/lib/chats/storage.ts`, plus their tests. No schema change, so no
  migration rollback.
- **Follow-up work worth new tickets (never folded into this plan).**
  A suffix-tolerant `reconcileChatHistory` — the alternative to the
  reload-recovery coupling, worth a ticket if reload friction shows up in
  practice. Per-user configurable size caps on VG-001's `chatCaps`
  pattern (`src/lib/account-access.ts:36-38`) if admins ever need
  per-user limits. The client reload prompt already has VG-063.
