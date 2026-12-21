---
ticket: VG-048
title: "Let users choose their chat model from an admin-managed catalog"
---

## Goal

Users chat on the model they picked from their admin-granted catalog, resolved
server-side from Postgres on every request. A removed, disabled, or revoked
selection fails with HTTP 400 before any OpenRouter request. The `X-Model`
header is gone, admins manage the catalog and per-user grants, and each
persisted assistant message records the model that produced it.

## Current behavior

Verified 2026-12-21 for the spec
(`docs/specs/VG-048-user-configurable-llm-models.md`); no drift since.

- The client always sends `X-Model: ENV.OPENROUTER_DEFAULT_MODEL`
  (`src/components/chat/ChatSession.tsx:113-118`), and the route validates it
  against a one-entry allowlist (`src/routes/api/chat.ts:23-27,89-93`;
  resolver at `src/lib/chats/model.ts:16-29`).
- No table stores models, grants, or selections
  (`src/lib/db/schema.ts:18-137`).
- Admin functions are `requireAdmin`-gated server functions returning status
  unions (`src/lib/admin/server.ts:9-18,42-116`).
- Authorization rereads the database per request
  (`src/lib/account-access.ts:21-38`).
- Team chats persist per chunk with revision CAS
  (`src/lib/chats/stream.ts:4-24`, `src/lib/chats/storage.ts:137-202`);
  inline chats are not persisted (`src/routes/api/chat.ts:127-143`). No
  message records its model.
- No test suite touches Postgres (`src/lib/db/schema.test.ts:1-82` asserts
  migration SQL through `PgDialect` without connecting).

## Implementation steps

1. **Add the three tables and one migration.** In `src/lib/db/schema.ts`: a
   `chatModelStatus` pgEnum (`active | disabled | removed`, precedent at
   :98); `chat_model` (uuid primary key, unique not-null `openrouterId`,
   not-null `displayName`, status defaulting to `active`, timestamps per the
   `user` pattern at :30-34); `chatModelGrant` (`userId` referencing
   `user.id` cascade, `modelId` referencing `chat_model.id` cascade, composite
   primary key on both, index on `modelId`); `chatModelSelection` (`userId`
   primary key referencing `user.id` cascade, `modelId` referencing
   `chat_model.id` with no cascade — rows are never deleted — timestamps).
   This step touches `src/lib/db/schema.ts`: the drizzle migration
   (`migration.sql` and `snapshot.json`) must be generated into exactly one
   new `drizzle/` folder and committed together (AGENTS.md). Generate via
   `pnpm dev` (Aspire runs `drizzle-kit generate` then `migrate`) or
   `pnpm db:generate` with `DATABASE_URL` set. Extend
   `src/lib/db/schema.test.ts` following the `latestThemeMigration` pattern
   (:29-49): the new folder holds both files, and its SQL creates the enum,
   the three tables, the unique `openrouterId` constraint, and no cascade on
   the selection's model reference.

2. **Rewrite the resolver as a pure function.** Replace
   `src/lib/chats/model.ts:16-29` with a resolver over injected rows: input
   `{ selection: { modelId } | null, model: { openrouterId, status } | null,
   hasGrant: boolean }`; output `{ status: "ok", model } | { status:
   "model_removed" | "model_disabled" | "grant_revoked" }`, exactly the
   spec's resolution matrix. Keep the module free of database imports so its
   tests stay client-free. Rewrite `src/lib/chats/model.test.ts:8-34` to
   cover the five matrix rows, including the defensive missing-row case
   resolving to `model_removed`.

3. **Resolve in the route from Postgres.** New `src/lib/models/queries.ts`:
   one joined select per caller (selection → `chat_model` → grant
   existence) feeding the pure resolver. In `src/routes/api/chat.ts`, delete
   the allowlist constants (:23-27) and the header read (:89-93); call the
   query with `access.id`, run the resolver, and map any non-ok status to
   `jsonError(400, status)` (:29-33). Resolution keeps its position before
   the transcript write (:95-107), so an unavailable model costs no write and
   no OpenRouter request — the fresh-read principle of
   `src/lib/account-access.ts:21-38`.

4. **Stop sending the header.** In
   `src/components/chat/ChatSession.tsx:113-118`, drop the `headers` option
   from `fetchServerSentEvents`. After this step,
   `grep -rn "X-Model" src/` returns nothing and VG-002's header allowlist is
   fully superseded.

5. **Stamp the resolved model on persisted assistant messages.** New
   `src/lib/chats/attribution.ts`:
   `stampChatModelMessages(messages, priorIds: ReadonlySet<string>, model)`
   returns a new array where assistant messages whose id is not in `priorIds`
   gain `metadata.model`; historical and user messages are untouched, and
   other metadata keys are preserved (the `UIMessage` metadata bag,
   `node_modules/@tanstack/ai/dist/esm/types.d.ts:661-669`). In
   `src/routes/api/chat.ts`, capture the reconciled message ids before
   generation, then apply the stamp at both write sites: the initial team-chat
   save (:95-107 — a no-op there, since no new ids exist yet, but it keeps
   every write path stamping) and inside the `persistChatStream` callback
   (:127-143) before each `saveOwnedTeamChat`, before the chunk is yielded.
   Only team chats persist, so inline chats are unaffected (:127-143). New
   `src/lib/chats/attribution.test.ts`: stamps only new assistant messages;
   leaves historical messages unstamped; the output survives
   `reconcileChatHistory` (`src/lib/chats/history.ts:4-51`); user messages
   are untouched. No SSE frame changes (`vgclaw-chat-streaming`).

6. **Extract a pure admin gate.** New `src/lib/admin/gate.ts`:
   `isAdminAccess(access: AccountAccess | null): boolean`, with a type-only
   import of `AccountAccess` (`src/lib/account-access.ts:6-11`) so the
   module stays free of database imports. Use it in `requireAdmin`
   (`src/lib/admin/server.ts:9-18`). New `src/lib/admin/gate.test.ts`: null,
   unapproved, and non-admin access fail; an approved admin passes. Every
   admin function's `forbidden` outcome flows from this one seam.

7. **Add the admin catalog and grant functions.** In
   `src/lib/admin/server.ts`, each gated by `requireAdmin` and shaped like
   `approveUser`'s zod-validated POST (:56-58): `listChatModels` (GET — every
   row with its status, for the admin list); `addChatModel` (POST, zod-trimmed
   non-empty `openrouterId` and `displayName` — inserts as `active`; a unique
   violation returns `duplicate`); `setChatModelStatus` (POST, zod `modelId`
   and status — any transition; a missing row returns `not_found`);
   `listGrantUsers` (GET — id, name, discordUsername, approved, ordered by
   createdAt; VG-041 tracks any index work, so none here); `listUserGrants`
   (POST, zod `userId` — that user's grants joined with catalog names);
   `grantChatModel` (POST, zod `userId` and `modelId` — verifies both rows
   exist, else `not_found`; inserts with `onConflictDoNothing`);
   `revokeChatModel` (POST — deletes the grant row; idempotent `ok`).
   Granting to an admin or to oneself uses the same functions; no special
   case exists.

8. **Add the user-facing model functions.** New
   `src/lib/models/server.ts`: `getMyChatModels` (GET — `getAccountAccess`
   gate returning `unauthenticated` or `pending` like `getAccountStatus` at
   `src/lib/admin/server.ts:20-40`; returns granted, active models plus the
   current selection's `modelId` or null) and `setMyChatModel` (POST, zod
   union `{ kind: "model", modelId: uuid } | { kind: "default" }`; same
   gate; the model path verifies granted and active, then upserts the
   selection row, returning `not_found` otherwise; the default path deletes
   the selection row). Choosing default is the explicit user action the
   spec's amended picker criterion requires.

9. **Register queries and keys.** In `src/lib/query-keys.ts:14-32`: a
   `chatModels` root with `myChatModels()`, and under the existing `admin`
   root add `adminChatModels()`, `adminGrantUsers()`, and
   `adminUserGrants(userId)`. In `src/lib/queries.ts`, add `queryOptions`
   wrappers calling the new functions, following
   `adminPendingUsersOptions` (:17-22). In
   `src/components/utils/AppHeader.tsx:59-62`, add the `chatModels` root to
   the sign-out removal list so one account's models never leak into the
   next session.

10. **Build the user picker.** New `src/components/utils/ModelModal.tsx`
    with a `ModelModal.module.css`, following ThemeModal's radiogroup pattern
    (`src/components/utils/ThemeModal.tsx:82-139`): one radio card per
    granted, active model plus a Default card showing
    `ENV.OPENROUTER_DEFAULT_MODEL` (already public client env,
    `src/components/chat/ChatSession.tsx:116` today); the current selection
    gets the selected classes and ACTIVE badge (:84-131); selecting calls
    `setMyChatModel` through a mutation with ThemeModal's saving state
    (:141-146) and AdminModal's feedback outcomes
    (`src/components/utils/AdminModal.tsx:20-28`); success invalidates
    `myChatModels`. Wire it into `src/components/utils/AppHeader.tsx`: add
    `"MODEL"` to `ModalId` (:14) and a handler (:27-37); a menu item beside
    THEME (:233-240) shown when the account is approved, gated the way
    `isAdmin` is derived (:74-77); the modal render beside the others
    (:282-284).

11. **Build the admin catalog and grants sections.** In
    `src/components/utils/AdminModal.tsx`, add two sections to the existing
    Stack (:199-327): MODEL CATALOG lists every row with its status plus
    DISABLE, REMOVE, and RESTORE controls, and an add-model form (two
    `TextInput`s; `duplicate` surfaces as feedback); MODEL GRANTS lists
    users from `listGrantUsers`, and selecting one shows their grants
    against the catalog with grant and revoke actions. Mutations follow the
    `AdminActionError` outcome pattern (:20-92) and invalidate the new admin
    keys. A REFRESH button follows the pending section (:205-214).

12. **Display the model in the transcript.** In
    `src/components/chat/index.tsx`, where roles branch (:123): for
    assistant messages carrying `metadata.model`, render a small label with
    that identifier using the existing chat styles
    (`src/components/chat/Chat.module.css`); messages without it render
    unchanged, so pre-attribution transcripts look the same.

13. **Run the focused verification and inspect both roles.** Run the
    commands below, then the two manual inspections from the spec's
    Verification section.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/model.test.ts src/lib/chats/attribution.test.ts src/lib/admin/gate.test.ts src/lib/db/schema.test.ts`
  — new and rewritten suites. The `--tsconfig` flag is mandatory (AGENTS.md).
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  — the streaming suites stay green unchanged (`vgclaw-chat-streaming`).
- `grep -rn "X-Model" src/` — returns nothing.
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>` —
  both exit 0.
- `pnpm build` — the route, server functions, and schema changed, so the
  build graph must pass.
- Migration: exactly one new `drizzle/` folder holding `migration.sql` and
  `snapshot.json` together.
- Manual, user role: the picker shows granted, active models plus Default;
  picking a model changes the next chat; a revoked model disappears; Default
  returns to `ENV.OPENROUTER_DEFAULT_MODEL`; a dead selection clears after
  picking Default or another granted model.
- Manual, admin role: add → grant → the user's picker gains it; disable → the
  user's next chat returns `model_disabled`; re-activate → it resolves again;
  remove → `model_removed`; revoke → `grant_revoked`; unapproved or
  non-admin callers get `forbidden`.

## Rollback and risks

- **Revert.** One lane commit: reverting restores the header path and drops
  the new tables' code. The migration is additive only (enum, tables,
  foreign keys), so reverted code ignores the objects. To fully undo the
  database, file a new dropping migration — never edit the committed one.
- **One extra read per chat request.** Resolution adds a single joined
  select per request, the same class as `getAccountAccess`
  (`src/lib/account-access.ts:21-38`); the fresh-read principle forbids
  caching it.
- **Reconcile must keep preserving metadata.** `history.ts:16-49` spreads
  stored messages, so stamps survive; the attribution test pins this so a
  future reconcile change cannot silently drop them.
- **Lint config in flight.** VG-052 (pedantic oxlint rules; ticket and spec
  untracked today) may land mid-lane and change lint results — run this
  plan's lint step against the config current at execution time.
- **Follow-up tickets, never folded here:** validate catalog identifiers
  against OpenRouter's live list on add (the free-text decision); a
  per-model grantee listing if admins ask for it; VG-041 already tracks the
  admin-lookup indexes; showing the model on streaming messages before
  reload.
