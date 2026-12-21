---
id: VG-048
name: "Let users choose their chat model from an admin-managed catalog"
description: "Chat runs on one deployment-wide model: the client sends X-Model with OPENROUTER_DEFAULT_MODEL and the server trusts it. Users cannot choose a model, and admins cannot control which models a user bills to the shared OpenRouter key. Add an admin-managed model catalog with per-user grants, let users pick from their grants, and make /api/chat return 400 when a selected model is removed or unavailable."
category: functionality
severity: medium
priority: 6
urgency: 5
effort: L
status: in-progress
files:
  - src/routes/api/chat.ts:89-93
  - src/components/chat/ChatSession.tsx:113-118
  - src/lib/db/schema.ts:18-37
  - src/lib/admin/server.ts:9-18
  - src/lib/account-access.ts:28-38
  - src/components/utils/AppHeader.tsx:282-284
  - .env.schema:10-11
related: [VG-002]
dependencies: []
---

## Description

Chat runs on one deployment-wide model today. The client always sends `ENV.OPENROUTER_DEFAULT_MODEL` in the `X-Model` header (`src/components/chat/ChatSession.tsx:113-118`), and the server passed that value to `openRouterText` after only an `as` cast, until VG-002 replaced the cast with allowlist validation (`src/routes/api/chat.ts:89-93`). No table stores models, and the `user` table has no model relation (`src/lib/db/schema.ts:18-37`). Users cannot choose a model, and admins cannot control which models a user bills to the shared OpenRouter key. VG-002 files the trust gap in that header; this ticket replaces the header with a per-user model stored in Postgres.

The end state adds three pieces to the database: a model catalog table, per-user grants, and a per-user selection. The catalog stores the OpenRouter model identifier (the string `openRouterText` takes), a display name, and an availability flag. Grants record which models each user may use; the selection records which of those the user has chosen. On every request, `/api/chat` resolves the caller's model from these tables and never trusts client input for it, following the fresh-database-read principle of `getAccountAccess` (`src/lib/account-access.ts:28-38`). A user with no selection keeps today's behavior and chats on `ENV.OPENROUTER_DEFAULT_MODEL` (`.env.schema:10-11`).

Who may do what:

| Action                            | Admin                      | Approved non-admin         |
| --------------------------------- | -------------------------- | -------------------------- |
| Add a model to the catalog        | Yes                        | No                         |
| Remove or disable a catalog model | Yes                        | No                         |
| Grant a model to a user           | Yes                        | No                         |
| Revoke a user's grant             | Yes                        | No                         |
| Select their own chat model       | Yes, from their own grants | Yes, from their own grants |

Admins select their own chat model from their own grants, like every other user. An admin can grant any model to themselves, so the chat route needs no special case.

When the caller's selected model is gone or unavailable, `/api/chat` returns HTTP 400 with a distinct machine-readable error code, before any OpenRouter request is made. Three admin actions put a caller in that state: removing the model, disabling it, or revoking that caller's grant. Removal must keep the selection resolvable. An `onDelete: "set null"` or `cascade` on the selection would silently revert the user to the default model, so the contract holds only through soft removal or a delete blocked while selections reference the row.

This ticket closes the VG-002 hole by deleting the header path entirely: the per-user grant check replaces header validation. VG-002 may still land first as a static-enum stopgap. Whether to fold it into this ticket's lane is the developer's call.

## Acceptance Criteria

- **Schema and migration land together.** `src/lib/db/schema.ts` gains a model catalog table (OpenRouter identifier, display name, availability flag, timestamps) plus relations for per-user grants and per-user selection. The schema change produces one new `drizzle/` migration folder whose `migration.sql` and `snapshot.json` are committed together, as AGENTS.md requires.
- **The chat route resolves the model server-side.** After the change, `grep -rn "X-Model" src/` returns nothing: `ChatSession.tsx` stops sending the header and `chat.ts` stops reading it. `/api/chat` uses the caller's selected model, or `ENV.OPENROUTER_DEFAULT_MODEL` when no selection exists; the env var stays declared in `.env.schema` as that fallback.
- **Unavailable selections fail with 400.** For each admin action — remove the model, disable the model, revoke the caller's grant — the caller's next POST to `/api/chat` returns HTTP 400 with a distinct machine-readable error code, before any OpenRouter request is made. A `node:test` suite covers the resolution matrix: a selected, granted, available model resolves to that model; removal, disabling, and revocation each produce the 400 error; no selection resolves to the default.
- **Removal never silently reverts.** Deleting or disabling a model that a user has selected does not clear or cascade that selection. The schema uses soft removal or blocks the delete while selections reference the row, and a test removes a selected model and asserts the 400 from the previous criterion.
- **Users select only granted models.** Every user, admins included, sets their selection from their own granted, available models; selecting anything else returns a defined failure status. A test covers the rejection.
- **Admin functions are gated.** Adding a model, removing or disabling one, granting access, and revoking access are server functions gated like `requireAdmin` (`src/lib/admin/server.ts:9-18`): unauthenticated, unapproved, or non-admin callers receive `forbidden`. Tests cover each gate.
- **Both surfaces are reachable in the UI.** Approved users pick their model from a user-facing control following the AppHeader modal pattern (`src/components/utils/AppHeader.tsx:282-284`); admins manage the catalog and grants from the admin surface (`AdminModal`). The user-facing picker lists only granted, available models, so a revoked or removed model disappears from it. Verified by inspection in both roles.
- **Focused verification passes.** The new and changed `node:test` suites pass with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>`, and `pnpm exec oxlint` on the changed files exits 0.

## Evidence

- `src/routes/api/chat.ts:89-93` — VG-002 replaced the old `as` cast (at `:96-98` before that lane merged) with `resolveChatModel` allowlist validation returning HTTP 400 `invalid_model` for unlisted values; this ticket replaces the header path entirely.
- `src/components/chat/ChatSession.tsx:113-118` — the only client sender of `X-Model` (grep-verified across `src/`).
- `src/lib/db/schema.ts:18-37` — the `user` table has no model column or relation; the schema defines no model table (full-file read).
- `src/lib/admin/server.ts:9-18` — the `requireAdmin` gate the new admin functions should reuse.
- `src/lib/account-access.ts:28-38` — the fresh-database authorization read that model resolution should follow.
- `src/components/utils/AppHeader.tsx:282-284` — the modal pattern (`AuthModal`, `ThemeModal`, `AdminModal`) where the user-facing picker and admin management belong.
- `.env.schema:10-11` — `OPENROUTER_DEFAULT_MODEL`, today's only model source.
- `drizzle/` — every migration folder holds `migration.sql` and `snapshot.json` together (glob-verified 2026-12-21); `package.json:11-12` defines `db:generate` and `db:migrate`.
