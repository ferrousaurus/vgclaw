---
ticket: VG-002
title: "Validate the X-Model header against a server-side allowlist"
---

## Goal

The server validates `X-Model` against a server-side allowlist seeded with
`ENV.OPENROUTER_DEFAULT_MODEL`; an unlisted value returns HTTP 400 with
`invalid_model` before any database write; a missing header falls back to the
default model. Mirrors the approved spec
`docs/specs/VG-002-model-header-allowlist.md` and the ticket's verification
at `docs/tickets/accepted/02-model-header-allowlist.md:30-32`.

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-002-model-header-allowlist.md`: the server casts the
client-controlled header straight into the adapter at
`src/routes/api/chat.ts:96-98` and passes it to `openRouterText` at :100-101;
the shipped client only ever sends `ENV.OPENROUTER_DEFAULT_MODEL`
(`src/components/chat/ChatSession.tsx:113-118`); those two sites are the
whole `X-Model` surface (grep verified); the model is read after the initial
transcript save at `src/routes/api/chat.ts:82-94`.

## Implementation steps

1. **Add the allowlist and validation** in `src/routes/api/chat.ts`: a
   server-side allowlist containing exactly `ENV.OPENROUTER_DEFAULT_MODEL`
   (spec §6, decision D3). Validate the header value against it with zod.
   The exact zod mechanism is the implementer's choice — the allowlist is
   seeded from a runtime env var, so `z.string().refine` over a
   `Set<string>` (or equivalent) is expected; a literal `z.enum` cannot
   reference env values.
2. **Reject before the first write.** Hoist the model resolution and
   validation above the initial transcript save
   (`src/routes/api/chat.ts:82-94`), so a rejected model costs no database
   write. An unlisted value returns `jsonError(400, "invalid_model")`,
   following the helper at `src/routes/api/chat.ts:22-26` and the naming
   style of `invalid_chat_request` at :48. A missing header keeps the
   existing `?? ENV.OPENROUTER_DEFAULT_MODEL` fallback. The `as` cast at
   :96-98 disappears — the value reaches `openRouterText` only after
   passing validation.
3. **Add the focused test.** A new test proves the three outcomes: unlisted
   `X-Model` returns HTTP 400 with `invalid_model`; a missing header uses
   the default; a listed header is accepted. The route handler is inline at
   `src/routes/api/chat.ts:31` with no test seam — extract the validation
   into a small module and test it directly, or test the handler following
   the pattern of `src/routes/api/status.test.ts`. No client change:
   `src/components/chat/ChatSession.tsx` is untouched (spec resolves the
   open point: the server alone enforces).
4. **No stream-shape change.** This adds a pre-stream JSON rejection like
   the existing `jsonError` responses; no event frames, persistence
   callbacks, or client parser change (vgclaw-chat-streaming invariants,
   restated in the spec's Constraints).

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json <the new test file>` —
  the `--tsconfig` flag is mandatory.
- `pnpm lint` — source changed.
- `pnpm build` — the chat pipeline file changed; SSE generator types break
  silently (vgclaw-chat-streaming). In a fresh worktree, supply non-secret
  placeholder values for the six required env vars — varlock validates
  config at build time.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/stream.test.ts src/lib/chats/history.test.ts`
  — the chat-pipeline suites vgclaw-chat-streaming requires for changes
  touching `src/routes/api/chat.ts`.
- `pnpm exec oxfmt <changed files>`.

## Rollback and risks

- **Revert** is restoring `src/routes/api/chat.ts` and deleting the new test
  file. No schema, no migrations, no client code.
- **Risk: allowlist drift.** The allowlist is one constant; extending it is a
  one-line edit plus a test update.
- **Follow-ups:** multi-model support or a model picker would be new tickets,
  never additions here (one ticket, one problem).

## Completion log

Executed 2026-12-21 on branch `VG-002-model-header-allowlist`.

### What changed

- Added `src/lib/chats/model.ts`. It creates a zod validator over a `Set` of approved model ids. A missing `X-Model` header falls back to the default model. An unlisted value returns a pre-stream JSON response with HTTP status 400 and the body `{"error":"invalid_model"}`. A listed value is accepted as the typed model for `openRouterText`.
- Updated `src/routes/api/chat.ts`. The server allowlist is one constant, `APPROVED_CHAT_MODELS = [ENV.OPENROUTER_DEFAULT_MODEL]`. Model resolution now runs before `saveOwnedTeamChat`, so a rejected model causes no database write. The old `as` cast is gone. The client and the stream shape are unchanged.
- Added `src/lib/chats/model.test.ts` with three tests: unlisted header returns HTTP 400 with `invalid_model`; missing header uses the default; listed header is accepted.
- Updated the ticket status in `docs/tickets/accepted/02-model-header-allowlist.md` from `defined` to `in-progress`, then to `completed`.

### Deviations

- Used `z.custom<ChatModel>` instead of `z.string().refine`. It validates the same allowlist at runtime, and it gives the adapter's model type without adding a cast.
- Extracted the validation into `src/lib/chats/model.ts`, which the plan allowed.
- The worktree had no `.env` file. The first `pnpm build` stopped at varlock config validation because six required variables were empty. The build was re-run with non-secret placeholder values for `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET`, and it passed.

### Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/chats/model.test.ts` — exit 0; 3 tests passed.
- `pnpm lint` — exit 0.
- `pnpm build` (with placeholder required env vars) — exit 0. The first run without them exited 1 at varlock config validation.
- `pnpm exec oxfmt src/routes/api/chat.ts src/lib/chats/model.ts src/lib/chats/model.test.ts` — exit 0.

**Reconciliation note (2026-12-21, orchestrator)**

The orchestrator re-ran verification after the lane handed back, adding the
two chat-pipeline suites the verification list above originally omitted
(vgclaw-chat-streaming requires them for any change touching
`src/routes/api/chat.ts`): `model.test.ts` + `stream.test.ts` +
`history.test.ts` — 13 passed, 0 failed, exit 0. `pnpm lint` — exit 0.
`pnpm build` with non-secret placeholder env values — exit 0. The plan's
Verification section now lists the suites and the build-env note. The
ticket's stale citation `src/routes/api/chat.ts:96-98` was refreshed to
`:89-93` (the model resolution moved above the transcript save; the old cast
is gone). The varlock test/build environment friction is filed as a new
grooming ticket (VG-050) rather than folded into this lane.
