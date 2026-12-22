---
kind: spec
ticket: VG-002
verified: 2026-12-21
---

# Validate the X-Model header against a server allowlist

**Purpose:** define what VG-002 changes in `/api/chat` and the constraints the
change must respect, for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-002's plan and executes it. **Verified:** 2026-12-21.

## Current behavior

- **Unvalidated header chooses the model.** The server reads the
  client-controlled `X-Model` header and casts it to the adapter's model type
  with no validation (`src/routes/api/chat.ts:96-98`).
- **The cast value reaches the paid adapter.** `chat({ adapter:
  openRouterText(model), ... })` bills whatever model the header named to the
  project's OpenRouter key (`src/routes/api/chat.ts:100-101`).
- **The shipped client sends one model.** `ChatSession` always sends
  `ENV.OPENROUTER_DEFAULT_MODEL` (`src/components/chat/ChatSession.tsx:113-118`,
  header at :116). No user-facing feature chooses a model.
- **These two sites are the whole surface.** `X-Model` appears nowhere else in
  `src/` (grep verified 2026-12-21).
- **A rejection pattern already exists.** The route answers bad input with a
  JSON error before generation starts: the `jsonError` helper at
  `src/routes/api/chat.ts:22-26`, used for `invalid_chat_request` (:48),
  `invalid_advisor_context` (:55), and `invalid_team_chat` (:61).
- **The model is read late.** The read at :96 sits after the initial transcript
  save at `src/routes/api/chat.ts:82-94`.

## Required end state

Mirrors `docs/tickets/accepted/02-model-header-allowlist.md:26-32` and decision D3:

- **Allowlist, reject with 400.** The server validates `X-Model` against a zod
  enum of approved model ids. An unlisted value returns HTTP 400 with a JSON
  error body, following the existing `jsonError` pattern
  (`src/routes/api/chat.ts:22-26`) and its naming style — use `invalid_model`.
- **One approved model today.** The allowlist contains exactly
  `ENV.OPENROUTER_DEFAULT_MODEL` (decision D3,
  `docs/specs/00-priority-9-plus.md` §6). It lives in one server-side constant;
  extend it by editing that constant.
- **Missing header keeps the default.** The existing
  `?? ENV.OPENROUTER_DEFAULT_MODEL` fallback stays (`src/routes/api/chat.ts:96`).
- **No unvalidated cast.** The value reaches `openRouterText` only after
  passing the enum; the `as` cast at :96-98 disappears.
- **Reject before the first write.** The check runs before the initial
  transcript save at `src/routes/api/chat.ts:82-94`, so a rejected model costs
  no database write.

## Constraints

- **Stream shape unchanged.** This change adds a pre-stream JSON rejection,
  exactly like the existing `jsonError` responses. It touches no event frames,
  no persistence callbacks, and no client parser (vgclaw-chat-streaming
  invariants).
- **No client change.** `src/components/chat/ChatSession.tsx:113-118` already
  sends the default model, which the allowlist admits. This resolves the §11
  open point in `docs/specs/00-priority-9-plus.md`: the server alone enforces
  the allowlist.
- **One ticket, one problem.** Multi-model support and a model picker are
  future tickets, not part of VG-002.

## Verification

Mirrors `docs/tickets/accepted/02-model-header-allowlist.md:30-32` and
`docs/specs/00-priority-9-plus.md` §8:

- **Focused test.** A new test proves the three outcomes: unlisted `X-Model`
  returns HTTP 400 with `invalid_model`; a missing header falls back to the
  default; a listed header is accepted. The chat route has no test seam today
  (its handler is inline at `src/routes/api/chat.ts:31`), so the plan picks
  the mechanics — an extracted validation module tested directly, or a handler
  test following `src/routes/api/status.test.ts`.
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
