---
kind: spec
ticket: VG-048
verified: 2026-12-21
---

# Let users choose their chat model from an admin-managed catalog

**Purpose:** define the catalog, grant, and selection tables, the server-side
model resolution that replaces the `X-Model` header, and the two UI surfaces
that manage them, for review before the plan is written.
**Reader:** the developer reviewing this spec, and the session that writes
VG-048's plan and executes it. **Verified:** 2026-12-21.

Items marked **[D]** were settled in the clarification round of 2026-12-21.
They amend or extend the ticket where the ticket left a decision open.

## Current behavior

- **One deployment-wide model.** The client always sends
  `X-Model: ENV.OPENROUTER_DEFAULT_MODEL`
  (`src/components/chat/ChatSession.tsx:113-118`). That is the only sender in
  `src/` (grep verified 2026-12-21).
- **The server validates but never chooses.** `resolveChatModel` checks the
  header against `APPROVED_CHAT_MODELS = [ENV.OPENROUTER_DEFAULT_MODEL]`
  (`src/routes/api/chat.ts:23-27`, resolver at `src/lib/chats/model.ts:16-29`).
  Unlisted values return HTTP 400 `invalid_model` at `chat.ts:89-93`, before
  the transcript write at `:95-107` and generation at `:109-124`. VG-002
  (accepted) landed this allowlist; its tests are
  `src/lib/chats/model.test.ts:8-34`. The ticket's "VG-002 may still land
  first" wording is stale — it has landed.
- **Postgres stores no model state.** `src/lib/db/schema.ts:18-37` defines
  `user` with no model column or relation, and no table holds models, grants,
  or selections (full-file read).
- **The admin surface is approvals and promotion.** `requireAdmin` gates three
  server functions — `listPendingUsers`, `approveUser`, `promoteUser`
  (`src/lib/admin/server.ts:9-18,42-116`). The UI is
  `src/components/utils/AdminModal.tsx:188-330` with two sections, opened from
  `src/components/utils/AppHeader.tsx:31-33,284`.
- **Authorization rereads the database.** `getAccountAccess` re-queries the
  user row on every request (`src/lib/account-access.ts:21-38`); the chat
  route calls it first (`src/routes/api/chat.ts:41-49`).
- **The fallback model is free.** `.env.schema:10-11` declares
  `OPENROUTER_DEFAULT_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free`, so the
  catalog's job is controlling which paid models users may bill.
- **Team chats persist per chunk.** `persistChatStream` saves each changed
  transcript before delivering it (`src/lib/chats/stream.ts:4-24`) through
  `saveOwnedTeamChat`'s revision CAS (`src/lib/chats/storage.ts:137-202`).
  Stored history reconciles on load (`src/lib/chats/history.ts:4-51`). Inline
  chats are not persisted (`src/routes/api/chat.ts:127-143`). No message
  records the model that produced it.
- **No test suite touches Postgres.** `src/lib/db/schema.test.ts:1-82`
  asserts migration SQL through `PgDialect` without connecting, and no test
  file references a database (grep verified 2026-12-21).

## Required end state

Mirrors the Acceptance Criteria of
`docs/tickets/48-user-configurable-llm-models.md` unless an item is marked
**[D]**.

- **Three tables land in one migration.** `src/lib/db/schema.ts` gains a
  `chat_model` catalog (unique OpenRouter identifier, display name, status,
  timestamps), a `chat_model_grant` table keyed on (user, model), and a
  `chat_model_selection` table holding at most one row per user. Status is an
  `active | disabled | removed` enum, following the `pgEnum` precedent at
  `src/lib/db/schema.ts:98` **[D]**. Exactly one new `drizzle/` folder
  results; its `migration.sql` and `snapshot.json` commit together.
- **The header path disappears.** `grep -rn "X-Model" src/` returns nothing:
  `ChatSession.tsx` stops sending it, `chat.ts` stops reading it, and
  `src/lib/chats/model.ts` with `model.test.ts` are rewritten around database
  resolution. VG-002's header allowlist is superseded.
- **Resolution is a fresh database read.** `/api/chat` resolves the caller's
  model from the three tables on every request, following `getAccountAccess`
  (`src/lib/account-access.ts:21-38`). Client input never supplies the model.
  Resolution keeps its current position (`src/routes/api/chat.ts:89-93`):
  before the transcript write and before any OpenRouter request.
- **The resolution matrix is fixed.** Given the caller's rows, resolution
  returns exactly one outcome:

  | Selection | Catalog row status | Grant | Outcome |
  | --- | --- | --- | --- |
  | none | — | — | `ENV.OPENROUTER_DEFAULT_MODEL` (`.env.schema:10-11`) |
  | present | active | present | that model |
  | present | removed or missing | any | 400 `model_removed` |
  | present | disabled | any | 400 `model_disabled` |
  | present | active | absent | 400 `grant_revoked` |

  The three codes are distinct machine-readable strings **[D]**, returned
  through the `jsonError` convention (`src/routes/api/chat.ts:29-33`).
- **Removal never silently reverts.** Catalog rows are never hard-deleted;
  remove and disable are status transitions, so grants and selections keep
  their references **[D]**. No cascade or set-null touches a selection.
  Re-activating a model restores its grants and selections.
- **Users select only granted, active models.** A user-facing server function
  sets the caller's selection, or clears it. The target must be a granted,
  active catalog row; anything else returns a defined non-ok status — use
  `not_found`, the non-leaking convention of `promoteUser`
  (`src/lib/admin/server.ts:86`). Choosing the default clears the stored
  selection **[D]**. Admins use the same function from their own grants; the
  chat route has no admin special case.
- **Admin functions are gated like `requireAdmin`.** Adding a model, setting
  its status, granting, and revoking are server functions gated by the
  `requireAdmin` pattern (`src/lib/admin/server.ts:9-18`); unauthenticated,
  unapproved, and non-admin callers receive `forbidden`. Identifiers are free
  text; adding a model performs no OpenRouter lookup **[D]**. Grants are
  managed per user, which adds an admin user-list function **[D]**.
- **Users pick from a picker following the AppHeader modal pattern.** A new
  menu item and modal join AUTH, THEME, and ADMIN
  (`src/components/utils/AppHeader.tsx:14,27-37,282-284`). The picker lists
  the caller's granted, active models plus an explicit Default entry; revoked,
  disabled, and removed models disappear from it **[D]**. This amends the
  ticket's "lists only granted, available models" criterion, so a user can
  always return to the fallback model.
- **Admins manage the catalog and per-user grants in `AdminModal`.** New
  sections join pending approvals and promotion
  (`src/components/utils/AdminModal.tsx:188-330`).
- **Each persisted assistant message records its model.** A team-chat run
  stamps the resolved OpenRouter identifier onto the assistant messages it
  creates, in the `UIMessage` metadata bag
  (`node_modules/@tanstack/ai/dist/esm/types.d.ts:661-669`) **[D]** — an added
  scope beyond the ticket's criteria. The transcript UI displays it for
  messages that carry it (`src/components/chat/index.tsx:123` renders the
  roles). Messages persisted before this change stay unstamped and display
  nothing; no code path stamps a historical message with the current run's
  model.

## Constraints

- **Streaming invariants hold.** Attribution must not weaken per-chunk
  whole-row persistence, the revision CAS, or reconciliation
  (`vgclaw-chat-streaming`; `src/lib/chats/stream.ts:4-24`,
  `src/lib/chats/storage.ts:137-202`, `src/lib/chats/history.ts:4-51`).
  Reconciliation spreads stored messages, so metadata survives merges. No SSE
  frame changes: attribution lives in stored transcripts only, so the client
  parser and the persistence callback contracts stay as they are.
- **Authorization stays fresh.** Model resolution queries Postgres per
  request; add no caching layer. `src/lib/account-access.ts:13-20` documents
  the principle.
- **Soft removal is the only removal.** No code path deletes a `chat_model`
  row, so the selection's foreign key needs no cascade or set-null behavior.
- **Scope stays closed.** No OpenRouter live-list validation, no bulk grants
  **[D]**, no per-run spend caps (VG-001's territory), no inline-chat
  persistence. The `X-Model` header is deleted, not repurposed.
- **The UI follows the app's real components.** New surfaces reuse the
  Mantine modal patterns of `AuthModal`, `ThemeModal`, and `AdminModal`
  (`src/components/utils/AppHeader.tsx:282-284`). `docs/ui-elements.md`
  documents the Emerald reconstruction; its pixel geometry does not govern
  these screens.
- **Tests use pure seams over injected rows.** Resolution and the admin gates
  decide over injected data, tested the way `createChatModelResolver` is today
  (`src/lib/chats/model.test.ts:8-34`); the query layer stays thin **[D]**.
  No test harness acquires a database.
- **Schema work follows the drizzle workflow.** The implementing session loads
  the drizzle and Postgres schema-design skills before editing
  `src/lib/db/schema.ts` or generating migrations (AGENTS.md).

## Verification

Mirrors the ticket's "Focused verification passes" and both inspection
criteria.

- **Focused suites pass.** Run the changed suites with
  `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` — the
  `--tsconfig tsconfig.app.json` flag is mandatory (AGENTS.md). Coverage: the
  resolution matrix above (clean resolve, the three 400 codes, default
  fallback); selection rejection of a non-granted or non-active model; each
  admin gate returning `forbidden`; attribution stamps surviving
  reconciliation, and historical messages staying unstamped.
- **Streaming suites stay green.** `src/lib/chats/stream.test.ts` and
  `src/lib/chats/history.test.ts` pass unchanged, and `pnpm build` succeeds —
  SSE generator types break silently (`vgclaw-chat-streaming`).
- **Migration check.** The new `drizzle/` folder holds `migration.sql` and
  `snapshot.json` together, and its statements match the three new tables.
- **Header check.** `grep -rn "X-Model" src/` returns nothing.
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>` both exit 0.
- **Inspect as a user.** Approved account: the picker shows granted, active
  models plus Default; picking a model changes the next chat; a revoked model
  disappears; Default returns to `ENV.OPENROUTER_DEFAULT_MODEL`; a dead
  selection surfaces the 400 and clears after picking Default or another
  granted model.
- **Inspect as an admin.** Add a model, grant it, and watch the user's picker
  gain it; disable it and watch the user's next chat return `model_disabled`;
  re-activate and watch it resolve again. Remove produces `model_removed`;
  revoke produces `grant_revoked`. An unapproved or non-admin account
  receives `forbidden` from every admin function.
