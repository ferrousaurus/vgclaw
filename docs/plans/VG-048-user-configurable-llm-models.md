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

Re-grounded on 2026-12-21 against the lane branch point (1a828fc), after
concurrent VG-001, VG-004, VG-052, and VG-053 work shifted line anchors.

- The client always sends `X-Model: ENV.OPENROUTER_DEFAULT_MODEL`
  (`src/components/chat/ChatSession.tsx:113-118`), and the route validates it
  against a one-entry allowlist (`src/routes/api/chat.ts:32-36,145-148`;
  resolver at `src/lib/chats/model.ts:19-32`).
- No table stores models, grants, or selections
  (`src/lib/db/schema.ts:19-156`).
- `requireAdmin` gates every admin function through the pure `approvedAdmin`
  seam (`src/lib/admin/server.ts:16-19`,
  `src/lib/admin/chat-caps.ts:12-17`); the chat-caps functions delegate to
  store-injected handlers (`src/lib/admin/server.ts:119-185`).
- Authorization rereads the database per request
  (`src/lib/account-access.ts:23-55`).
- Team chats persist through a throttled save loop with revision CAS
  (`src/lib/chats/stream.ts:15-70`, `src/lib/chats/storage.ts:141-185`);
  inline chats are not persisted (`src/routes/api/chat.ts:213-227`). No
  message records its model.
- No test suite touches Postgres (`src/lib/db/schema.test.ts:1-119` asserts
  migration SQL through `PgDialect` without connecting).

## Implementation steps

1. **Add the three tables and one migration.** In `src/lib/db/schema.ts`: a
   `chatModelStatus` pgEnum (`active | disabled | removed`, precedent at
   :117); `chat_model` (uuid primary key, unique not-null `openrouterId`,
   not-null `displayName`, status defaulting to `active`, timestamps per the
   `user` pattern at :31-35); `chatModelGrant` (`userId` referencing `user.id`
   cascade, `modelId` referencing `chat_model.id` cascade, composite primary
   key on both, index on `modelId`); `chatModelSelection` (`userId` primary
   key referencing `user.id` cascade, `modelId` referencing `chat_model.id`
   with no cascade — rows are never deleted — timestamps). This step touches
   `src/lib/db/schema.ts`: the drizzle migration (`migration.sql` and
   `snapshot.json`) must be generated into exactly one new `drizzle/` folder
   and committed together (AGENTS.md). Generate with a placeholder
   `DATABASE_URL` (the config only checks the variable at load,
   `drizzle.config.ts:3-7`) or via `pnpm dev`. Extend
   `src/lib/db/schema.test.ts` following the `user_chat_caps` pairing pattern
   (:98-119): the new folder holds both files, and its SQL creates the enum,
   the three tables, and the unique `openrouterId` constraint, with no
   cascade on the selection's model reference.

2. **Rewrite the resolver as a pure function.** Replace
   `src/lib/chats/model.ts:19-32` with a resolver over injected rows: input
   `{ selection: { modelId } | null, model: { openrouterId, status } | null,
   hasGrant: boolean }`; output `{ status: "ok", model } | { status:
   "model_removed" | "model_disabled" | "grant_revoked" }`, exactly the
   spec's resolution matrix. Keep the module free of database imports so its
   tests stay client-free. Rewrite `src/lib/chats/model.test.ts:8-34` to
   cover the five matrix rows, including the defensive missing-row case
   resolving to `model_removed`.

3. **Resolve in the route from Postgres.** New `src/lib/models/queries.ts`:
   one joined select per caller (selection → `chat_model` → grant
   existence) feeding the pure resolver, shaped like the single joined read
   of `getAccountAccess` (`src/lib/account-access.ts:30-42`). In
   `src/routes/api/chat.ts`, delete the allowlist constants (:32-36) and the
   header read inside `prepareChatMessages` (:145-148); call the query with
   `access.id`, run the resolver, and map any non-ok status to
   `jsonError(400, status)` (:38-45). Resolution keeps its position before
   the transcript write (:150-162), so an unavailable model costs no write and
   no OpenRouter request.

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
   save (:150-162 — a no-op there, since no new ids exist yet, but it keeps
   every write path stamping) and inside the `persistChatStream` callback
   (:213-227) before each `saveOwnedTeamChat`, at whatever cadence the
   throttled loop saves. Only team chats persist, so inline chats are
   unaffected (:213-227). New `src/lib/chats/attribution.test.ts`: stamps
   only new assistant messages; leaves historical messages unstamped; the
   output survives `reconcileChatHistory` (`src/lib/chats/history.ts:4-66`);
   user messages are untouched. No SSE frame changes
   (`vgclaw-chat-streaming`).

6. **Reuse the extracted admin gate.** The pure gate already exists:
   `approvedAdmin` (`src/lib/admin/chat-caps.ts:12-17`), typed by `AdminGate`
   (:19) and tested at `src/lib/admin/chat-caps.test.ts:74-80`. The new model
   handlers take `requireAdmin: AdminGate` exactly as the caps handlers do
   (`chat-caps.ts:47-54,90-98`), and their gate tests reuse the
   `gateFor`/`forbiddenStore` pattern (`chat-caps.test.ts:14-72`) inside the
   new module's test file. No new gate module is needed.

7. **Add the admin catalog and grant functions through the caller/store
   seam.** New `src/lib/admin/chat-models.ts` mirrors
   `src/lib/admin/chat-caps.ts`: pure handlers — `listChatModelsForCaller`,
   `addChatModelForCaller`, `setChatModelStatusForCaller`,
   `listGrantUsersForCaller`, `listUserGrantsForCaller`,
   `grantChatModelForCaller`, `revokeChatModelForCaller` — each taking
   `requireAdmin: AdminGate` and a store. Result unions carry `forbidden`,
   `not_found`, `duplicate` (a unique `openrouterId`), and `ok`; identifiers
   are zod-trimmed non-empty free text; `setChatModelStatus` allows any
   status transition; grant and revoke verify both rows exist (`not_found`
   otherwise), inserts use `onConflictDoNothing`, and revoke is idempotent.
   A drizzle store binds Postgres in `src/lib/admin/server.ts` following
   `adminChatCapsStore` (:119-170), and thin server functions wire the
   handlers like `getUserChatCaps` (:172-185). New
   `src/lib/admin/chat-models.test.ts` covers the four forbidden callers (the
   store is never touched), the ok paths, and `duplicate`/`not_found`, using
   the `gateFor` + throwing `forbiddenStore` pattern
   (`src/lib/admin/chat-caps.test.ts:14-72`).

8. **Add the user-facing model functions.** New
   `src/lib/models/server.ts`: `getMyChatModels` (GET — `getAccountAccess`
   gate returning `unauthenticated` or `pending` like `getAccountStatus` at
   `src/lib/admin/server.ts:21-41`; returns granted, active models plus the
   current selection's `modelId` or null) and `setMyChatModel` (POST, zod
   union `{ kind: "model", modelId: uuid } | { kind: "default" }`; same
   gate; the model path verifies granted and active, then upserts the
   selection row, returning `not_found` otherwise; the default path deletes
   the selection row). Choosing default is the explicit user action the
   spec's amended picker criterion requires. The handlers live in
   `src/lib/models/selection.ts` as a caller/store seam mirroring
   `chat-caps.ts`, so the selection-rejection criterion is testable without
   a database (`src/lib/models/selection.test.ts`); `server.ts` binds the
   drizzle store.

9. **Register queries and keys.** In `src/lib/query-keys.ts:14-32`: a
   `chatModels` root with `myChatModels()`, and under the existing `admin`
   root add `adminChatModels()`, `adminGrantUsers()`, and
   `adminUserGrants(userId)`. In `src/lib/queries.ts`, add `queryOptions`
   wrappers calling the new functions, following
   `adminPendingUsersOptions` (:17-22). In
   `src/components/utils/AppHeader.tsx:364-373`, add the `chatModels` root to
   the sign-out removal list so one account's models never leak into the
   next session.

10. **Build the user picker.** New `src/components/utils/ModelModal.tsx`
    with a `ModelModal.module.css`, following ThemeModal's card pattern
    (`src/components/utils/ThemeModal.tsx:53-89`): one radio card per
    granted, active model plus a Default card showing
    `ENV.OPENROUTER_DEFAULT_MODEL` (already public client env,
    `src/components/chat/ChatSession.tsx:116` today); the current selection
    gets the selected classes and ACTIVE badge; selecting calls
    `setMyChatModel` through a mutation with ThemeModal's saving state
    (`ThemeModal.tsx:140-145`) and AdminModal's feedback outcomes
    (`src/components/utils/admin-modal-actions.ts:24-32`); success
    invalidates `myChatModels`. Wire it into
    `src/components/utils/AppHeader.tsx`: add `"MODEL"` to `ModalId` (:14)
    and a handler (:336-350); a menu item beside THEME (:211-218) shown when
    the account is approved — extend `getAccountStatusDetails` (:60-79) with
    an `isApproved` field; the modal renders beside the others (:455-457)
    gated `isApproved && modal === "MODEL"`.

11. **Build the admin catalog and grants sections as section components.**
    Follow the shell composition (`src/components/utils/AdminModal.tsx:138-173`):
    new `AdminModalCatalogSection.tsx` (every model with its status plus
    DISABLE, REMOVE, and RESTORE controls, and an add-model form with two
    `TextInput`s; `duplicate` surfaces as feedback) and
    `AdminModalGrantsSection.tsx` (a user list from `listGrantUsers`;
    selecting one shows the catalog with grant and revoke actions). Wire
    mutations through a new `admin-model-actions.ts` factory module following
    `admin-modal-actions.ts:89-141` (AdminActionError outcomes at :24-32,
    invalidation in onSuccess), with section layout per
    `AdminModalPendingSection.tsx:98-127`. Add both sections to the shell's
    Stack. The shell's 150-line function limit puts ownership in
    `AdminModalModelsPanel.tsx` (state, queries, mutations) with handlers in
    `admin-model-handlers.ts`; the shell renders the panel, and
    `AdminActionError` gains a `duplicate` outcome.

12. **Display the model in the transcript.** In
    `src/components/chat/index.tsx`, where roles branch (:64): for assistant
    messages carrying `metadata.model`, render a small label with that
    identifier using the existing chat styles
    (`src/components/chat/Chat.module.css`) beside the role header (:82);
    messages without it render unchanged, so pre-attribution transcripts
    look the same.

13. **Run the focused verification and inspect both roles.** Run the
    commands below, then the two manual inspections from the spec's
    Verification section.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/model.test.ts src/lib/chats/attribution.test.ts src/lib/admin/chat-models.test.ts src/lib/models/selection.test.ts src/lib/db/schema.test.ts`
  — new and rewritten suites. The `--tsconfig` flag is mandatory (AGENTS.md).
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  — the streaming suites stay green unchanged (`vgclaw-chat-streaming`).
- `grep -rn "X-Model" src/` — returns nothing.
- `pnpm exec oxlint <changed files>` and `pnpm exec oxfmt <changed files>` —
  both exit 0.
- `pnpm lint` — the repo's current gate (oxlint with VG-052's pedantic rules
  plus react-doctor, `package.json`).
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
  (`src/lib/account-access.ts:23-55`); the fresh-read principle forbids
  caching it.
- **Reconcile must keep preserving metadata.** `history.ts:20-56` spreads
  stored messages, so stamps survive; the attribution test pins this so a
  future reconcile change cannot silently drop them.
- **Lint config landed.** VG-052 (pedantic oxlint categories) and VG-053
  (react-doctor in `pnpm lint`) landed before this lane started — run this
  plan's lint steps against that current config.
- **Follow-up tickets, never folded here:** validate catalog identifiers
  against OpenRouter's live list on add (the free-text decision); a
  per-model grantee listing if admins ask for it; VG-041 already tracks the
  admin-lookup indexes; showing the model on streaming messages before
  reload.

## Completion log (2026-12-21)

**What changed** — the lane at branch `VG-048-user-configurable-llm-models`,
12 commits from `0d1612b` to the lane tip:

- **Schema.** The `chat_model_status` enum plus `chat_model`,
  `chat_model_grant`, and `chat_model_selection`
  (`src/lib/db/schema.ts:159-201`); migration
  `drizzle/20261221231004_fearless_ben_urich/` holds `migration.sql` and
  `snapshot.json` together.
- **Resolution.** `src/lib/chats/model.ts` is now the pure matrix resolver;
  `src/lib/models/queries.ts` reads the caller's rows fresh per request;
  `src/routes/api/chat.ts` resolves inside `prepareChatMessages` before the
  transcript write and returns 400 `model_removed`, `model_disabled`, or
  `grant_revoked`.
- **Header.** Gone: `ChatSession.tsx` sends none, and
  `grep -rn "X-Model" src/` returns nothing.
- **Attribution.** `src/lib/chats/attribution.ts` stamps `metadata.model`
  on run-created assistant messages at both write sites; the transcript
  shows it beside ADVISOR (`src/components/chat/index.tsx`,
  `Chat.module.css`).
- **Admin surface.** `src/lib/admin/chat-models.ts` (seven caller/store
  handlers) with thin server functions and the drizzle store in
  `src/lib/admin/server.ts`; sections `AdminModalCatalogSection.tsx` and
  `AdminModalGrantsSection.tsx` under `AdminModalModelsPanel.tsx` in the
  shell.
- **User surface.** `ModelModal.tsx` (+ module CSS) joins the AppHeader
  menu for approved accounts, listing granted active models plus Default;
  `src/lib/models/selection.ts` and `server.ts` serve it; queries and keys
  are registered, and the `chatModels` root is cleared on sign-out
  (`AppHeader.tsx`) and session change (`Root.tsx`).

**Deviations from the plan, and why:**

- **Steps 2-4 share one commit** (`cac3b79`): the header criterion spans the
  resolver, the route, and the client, and each commit stays green.
- **Step 6 reused existing code:** `approvedAdmin`
  (`src/lib/admin/chat-caps.ts:12-17`) already is the pure gate, as the
  re-grounded plan records.
- **Step 8 gained a seam file:** `src/lib/models/selection.ts` mirrors the
  caps caller/store pattern so the selection-rejection criterion is
  testable without a database.
- **Step 11 outgrew two sections:** the shell's 150-line function limit put
  ownership in `AdminModalModelsPanel.tsx` with handlers in
  `admin-model-handlers.ts`, and `AdminActionError` gained a `duplicate`
  outcome (`admin-modal-actions.ts`).
- **Worktree setup deviated:** `opencode.worktree_create` resolved to the
  wrong repository (`vgclaw-opencode`), so the lane runs from a manual git
  worktree at
  `vgclaw-worktrees/VG-048-user-configurable-llm-models` with the session
  moved into it; the stray wrong-repo worktree was removed unmodified.
- **Re-ground before executing:** concurrent VG-001, VG-004, VG-052, and
  VG-053 work landed between spec grounding and execution; every citation
  was re-verified against the lane branch point and the spec and plan were
  re-grounded in commit `0d1612b`. No required end state changed.

**Verification evidence (every command exit 0):**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/model.test.ts src/lib/chats/attribution.test.ts src/lib/admin/chat-models.test.ts src/lib/models/selection.test.ts src/lib/db/schema.test.ts`
  — 32 tests pass (resolver matrix 6, attribution 4, admin gates and
  handlers 9, selection 5, schema and migration 8).
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  — 11 tests pass, unchanged.
- `grep -rn "X-Model" src/` — no matches.
- `pnpm exec oxfmt <the 30 changed src files>` and
  `pnpm exec oxlint <the 30 changed src files>` — clean.
- `pnpm lint` — oxlint plus react-doctor, "No issues found" (after
  parallelizing two independent awaits in `selection.ts:40`).
- `pnpm build` — `tsc -b` on both configs plus the client and SSR vite
  builds pass. The route-tree warnings for `status.test.ts` and
  `health.test.ts` predate this lane (VG-049 tracks them).
- Migration: `DATABASE_URL=<placeholder> pnpm exec drizzle-kit generate
  --output json` returned `{"status":"ok"}`; the new folder holds both
  files; `drizzle-kit skills version` reported 15.

**Left for the developer's accept review:**

- **Both manual inspections** need a running app with real env and a
  migrated database: the user picker (granted models plus Default, revoked
  models disappear) and the admin flows (add, grant, disable, re-activate,
  remove, revoke produce the picker changes and the 400 codes).
- **This worktree contains a gitignored `.env.local`** of throwaway
  placeholder values (no real secrets) so build verification could run.
  Replace or delete it before running the app.
- **Follow-up tickets to file:** validate catalog identifiers against
  OpenRouter's live list on add; a per-model grantee listing; showing the
  model during streaming before reload.
