---
kind: spec
ticket: VG-006
verified: 2026-12-22
---

# Cap chat request payloads and stored transcript size

**Purpose:** define what VG-006 caps in the chat route and the transcript
save — request body and message/part limits, plus a transcript size cap in
`saveOwnedTeamChat` — for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-006's plan and executes it. **Verified:** 2026-12-22.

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
- **Citation drift.** The ticket cited `src/routes/api/chat.ts:45-49` and
  `:44-49`; VG-001's landed merge restructured the route, and that region
  is now the tail of `releaseLeaseSafely` — the parse try/catch moved to
  `:85-90`. The ticket cited `src/lib/db/schema.ts:128`; that line now
  opens the `team` table (`:128-146`), and the messages column is at
  `:156`. The ticket cited `src/lib/chats/storage.ts:137-201`;
  `saveOwnedTeamChat` now spans `:167-211` (VG-004's landed collapse to
  one CAS UPDATE).
- **The caps that exist today are rate, spend, and concurrency only**
  (VG-001's landed work): the route checks them before parsing
  (`src/routes/api/chat.ts:238-260`), and the values are per-user database
  fields (`src/lib/account-access.ts:36-38`). The chats module's one size
  cap is the exported title constant
  (`src/lib/chats/storage.ts:8-9`).

## Required end state

Mirrors `docs/tickets/defined/06-chat-payload-and-transcript-caps.md:30-31`:

- **Request caps, rejected with 400** (ticket :30). The handler enforces a
  maximum body size and a maximum message and part count. A breach returns
  a clean 400 through the `jsonError` family
  (`src/lib/http-error.ts:1-8`) before any model call and before any
  database write. The check joins the body validation in
  `loadChatRequest` (`src/routes/api/chat.ts:81-112`); whether the body
  size is measured from headers before the parse or from the parsed
  result, the plan picks. The message and part counts are measurable from
  `params.messages` after the parse round-trip
  (`src/routes/api/chat.ts:123-125`). These caps bound the non-persisted
  path too, which otherwise sends the client's history straight to the
  model (`src/routes/api/chat.ts:172-175`).
- **Transcript cap in `saveOwnedTeamChat` — trim, not reject** (ticket
  :31, which offers "reject or trim"; this spec commits to trim). When a
  save's transcript exceeds the cap, the oldest messages are dropped
  before the CAS `UPDATE`, so the row shrinks under the cap and the chat
  continues. Grounding: `saveOwnedTeamChat` is the sole transcript write
  path — pre-generation (`src/routes/api/chat.ts:143-152`) and per
  persisted chunk (`src/routes/api/chat.ts:205-220`) — and its only
  failure contract is `null`, which callers treat as fatal: the stream
  save callback throws (`src/routes/api/chat.ts:215-217`) and tears down
  the SSE response, the exact failure VG-045 documents
  (`docs/tickets/defined/45-structured-stream-save-errors.md:20`). A cap
  that rejects would 409 every future send of a full chat
  (`src/routes/api/chat.ts:153-155`) with no recovery that ever shrinks
  the row. The code supports the trim variant: the `UPDATE` stores
  whatever array it receives (`src/lib/chats/storage.ts:186-193`), and
  each save is the whole row (VG-004's landed design).
- **Decision needed (developer review): concrete limits.** No code or
  ticket value grounds the numbers — maximum body bytes, message count,
  parts per message, and transcript size. The plan proposes defaults.
  VG-001's spec set its numbers the same way.
- **Caps as fixed module constants.** Exported constants in the chats
  module follow its own precedent
  (`src/lib/chats/storage.ts:8-9`). Per-user configurable size caps would
  be a schema change on VG-001's `chatCaps` pattern
  (`src/lib/account-access.ts:36-38`) — out of scope unless the developer
  asks for it.

## Constraints

- **Pre-stream JSON rejections only.** Every cap rejection is a plain 400
  JSON response, like the existing `jsonError` sites in the route
  (`src/routes/api/chat.ts:89-108`). No SSE frame, persistence callback,
  or client parser changes. A 400 returned after the stream lease is
  acquired still releases it through the handler's `finally`
  (`src/routes/api/chat.ts:234-253`, release at :280-284).
- **Per-chunk persistence and revision CAS unchanged.** Saves stay
  throttled to one write per 500 ms window plus a final flush, with
  `RUN_FINISHED` never delivered before storage
  (`src/lib/chats/stream.ts:15-34`, ordering guarantee at :59-63). Each
  save still writes the whole row under revision CAS
  (`src/lib/chats/storage.ts:186-201`). The trim happens before the
  `UPDATE`; a trimmed save still returns the stored record and advances
  the revision.
- **The trim interacts with reconcile — decision needed (developer
  review).** A trimmed row is a suffix of the running client's history,
  and `reconcileChatHistory` accepts only a stored prefix today
  (`src/lib/chats/history.ts:11-13`), so the first send after a trim
  would 409 the running tab until it reloads. Two grounded options: make
  reconcile tolerate a stored suffix, or accept the 409
  `chat_changed_reload_required` as the recovery signal and rely on
  reload. Rejecting at the cap is eliminated (see above). Whichever of
  VG-006 and VG-015 lands second must account for the other, because both
  touch the same mismatch handling.
- **Title stability.** `deriveTeamChatTitle` takes the first user text
  (`src/lib/chats/storage.ts:37-53`) and runs on every save (:189).
  Trimming the oldest messages must not silently rename an old chat to
  "New chat".
- **One ticket, one problem.** VG-015 heals the 409 deadlock on id drift,
  VG-045 converts stream save failures into structured errors, and
  VG-027 owns the client retry UI. None of those land here.
- **No schema changes, no migrations** with the module-constant design.

## Verification

Mirrors `docs/tickets/defined/06-chat-payload-and-transcript-caps.md:33-36`:

- **New focused tests.** The cap checks live in testable units; the plan
  picks the module (a helper under `src/lib/chats/` or alongside the
  route). Suites must cover:
  - an oversized body, an over-cap message count, and an over-cap part
    count each return 400 before any generation and before any database
    write;
  - `saveOwnedTeamChat` trims a transcript beyond the cap, returns the
    stored (trimmed) record, and advances the revision; under-cap saves
    stay byte-for-byte untouched;
  - the existing CAS and ownership rejection tests keep passing
    (`src/lib/chats/storage.test.ts:20-60`, `:85-129`).
- **Focused suites (the `--tsconfig` flag is mandatory — tsx skips the
  root tsconfig without it, per `AGENTS.md`):**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/storage.test.ts src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  plus the new cap suite the plan creates, appended to the same command.
- **Lint and format.** `pnpm exec oxlint <changed files>`;
  `pnpm exec oxfmt <changed files>`.
- **Build.** `pnpm build` — pipeline files change and SSE generator types
  break silently.
- **Migration check.** None expected. If the developer instead chooses
  per-user caps, the schema change produces one new `drizzle/` folder
  whose `migration.sql` and `snapshot.json` are committed together
  (`AGENTS.md`).
- **Runtime checks (developer-run; needs the Aspire stack per
  `AGENTS.md`).**
  - Ticket :35. Run `pnpm dev`, and as an approved test account POST an
    oversized history to `/api/chat` (a body past the cap, with many
    large messages). Confirm a clean HTTP 400 JSON error
    (`{"error": ...}`, `src/lib/http-error.ts:1-8`) and no model call
    (no spend recorded for the request).
  - Ticket :36. Continue one team chat past the transcript cap. Confirm
    replies keep streaming with no HTTP 500, and the stored row stays
    under the cap — for example
    `select length(messages::text) from team_chat where id = '<chat id>';`
    against the dev database.
