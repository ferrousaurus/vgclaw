---
ticket: VG-009
title: "Gate /api/status behind admin or an internal listener"
---

## Goal

GET `/api/status` is behind the admin gate: anonymous callers get 401 (no
session) or 403 (authenticated but not admin), admins get today's unchanged
200/503 readiness payload, and GET `/api/health` stays public with 200 for
liveness probes. Mirrors the ticket's Resolution and Verification sections
(`docs/tickets/accepted/09-gate-api-status-endpoint.md:24-27`). The spec settles the
design on the admin gate, not the internal-only port/token alternative.

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-009-gate-api-status-endpoint.md`; every citation below was
re-opened and still matches:

- `src/routes/api/status.ts:93-104` — GET `/api/status` is registered with no
  session, admin, or token check; any anonymous caller gets the full readiness
  response.
- `src/routes/api/status.ts:66-91` — `getStatusApiHandler` runs the db and
  redis probes concurrently and returns 200 with `{status, app, db, redis}`
  when both are healthy, or 503 otherwise. The probe timeout defaults to
  3 000 ms (constant at `src/routes/api/status.ts:23`, applied at line 69).
- `src/routes/api/status.ts:51-64` — probes import their clients lazily so
  liveness checks never load dependency clients.
- `src/routes/api/health.ts:3-20` — GET `/api/health` returns
  `{status: "healthy"}` with 200, unauthenticated, by design.
- The admin gate pattern already exists: `src/lib/account-access.ts:23-54` —
  `getAccountAccess(headers)` resolves the session and re-reads the user row
  fresh from Postgres, returning `null` when there is no valid session.
  `src/routes/api/chat.ts:71-83` shows the repo's error convention built on
  it: 401 `unauthenticated` for no session, 403 for non-authorized callers,
  using the shared `jsonError` helper (`src/routes/api/chat.ts:34-41`).
- No in-repo orchestrator consumes `/api/status`: neither `apphost.mts` nor
  `apphost.run.json` references a health or status endpoint, so adding a gate
  cannot break a repo-configured probe.

## Implementation steps

1. **Extract `jsonError` into `src/lib/http-error.ts`** and have
   `src/routes/api/chat.ts` import it (mechanical move — same function, same
   bodies), so `status.ts` can reuse the helper too. Why a shared module
   instead of importing it from `chat.ts`: `chat.ts` pulls a heavy graph
   (`@tanstack/ai`, advisor tools, and a module-scope `varlock/env` import at
   `src/routes/api/chat.ts:29`) that the status route and its tests should not
   carry, and the constraint requires the 401/403 bodies to match `/api/chat`
   exactly.
2. **Add the gate as an exported pure wrapper** in `src/routes/api/status.ts`:
   `authorizedStatusApiHandler(access: AccountAccess | null, options:
   ReadinessOptions = {})` — `access === null` returns 401 `unauthenticated`;
   `!access.isAdmin` returns 403 `forbidden`; otherwise it returns
   `getStatusApiHandler(options)` with the existing defaults (probes, 3 000 ms
   timeout). Import `AccountAccess` as a type-only import so tests never
   execute the auth/db graph. Code choices: 401 `unauthenticated` mirrors
   `src/routes/api/chat.ts:74-76`; 403 `forbidden` mirrors the repo's
   non-owner convention (`src/routes/api/chat.ts:115-117`) — approval is
   irrelevant to an admin gate, so the chat `pending` code does not apply.
3. **Gate the route** at `src/routes/api/status.ts:96-101`: the GET handler
   dynamically imports `getAccountAccess` (the file's documented lazy-import
   pattern, `src/routes/api/status.ts:49-54`) and calls
   `authorizedStatusApiHandler(await getAccountAccess(request.headers), { db:
   probeDatabase, redis: probeRedis, timeoutMs: DEFAULT_PROBE_TIMEOUT_MS })`.
   Why `getAccountAccess` and nothing else: authorization must come from the
   fresh database read, never from session data alone
   (`src/lib/account-access.ts:15-22`).
4. **Do not touch** the probe behavior, the 3 000 ms timeout, the response
   shape, or `/api/health` (`src/routes/api/health.ts:3-20`) — this ticket
   adds authorization only.
5. **Extend `src/routes/api/status.test.ts`** using the exported wrapper with
   the access decision passed directly: anonymous (`null`) returns 401 and
   runs no probes (pass probes that fail the test if invoked); authenticated
   non-admin returns 403; admin gets today's 200 payload unchanged (reuse the
   existing `ok` probes), and the existing 503/timeout tests stay intact.
   Passing the access decision as an argument is what keeps these tests free
   of the auth/db import.

Settled choice — gate placement: the spec allows the gate in the route handler
or an exported wrapper and recommends the wrapper for unit-testability; the
wrapper here takes the access decision as an argument so the gate itself is
tested without instantiating better-auth or the db client.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/status.test.ts`
  — the `--tsconfig` flag is mandatory.
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/health.test.ts`
  — the liveness suite must pass unchanged.
- `pnpm lint` — source files changed.
- `pnpm build` — the new module and wrapper must typecheck.
- `pnpm exec oxfmt src/lib/http-error.ts src/routes/api/chat.ts src/routes/api/status.ts src/routes/api/status.test.ts`
  — changed files only.
- Manual runtime checks, mirroring the ticket's Verification section:
  1. `curl -i http://localhost:5173/api/status` → 401 (anonymous) or 403 for
     a signed-in non-admin browser session.
  2. `curl -i http://localhost:5173/api/health` → 200 with
     `{status: "healthy"}`.
  3. Sign in as an admin and call `/api/status` from the browser session →
     200 with the `{db, redis}` payload.
- Because step 1 touches `chat.ts`, send one chat message during the manual
  pass to confirm `/api/chat` still behaves (the move is mechanical, but chat
  has no unit tests).

## Rollback and risks

- **Revert** is one commit: restore `chat.ts`'s local `jsonError`, delete
  `src/lib/http-error.ts`, restore the ungated route, drop the test additions.
  No schema, no migrations, no env changes.
- **Risk: an external orchestrator probing `/api/status`** would now get 401.
  None exists in the repo today (`apphost.mts` and `apphost.run.json`
  reference no status endpoint); if one is added later, that is the moment for
  the internal-only port/token design the ticket considered — file it as a new
  ticket.
- **Risk: chat regression from the `jsonError` move** — mitigated by
  `pnpm build` plus the manual chat smoke above.
- **Follow-ups worth filing as new tickets** (never folded in here): the
  internal token/port listener for orchestrators, only when an orchestrator
  actually starts probing.

## Completion log (2026-12-21)

### What changed

- Added `src/lib/http-error.ts` holding the `jsonError` helper, unchanged
  (same status, code and headers behavior as before).
- `src/routes/api/chat.ts` now imports `jsonError` from
  `#vgclaw/lib/http-error.ts` and no longer defines its own copy. Behavior is
  unchanged; this is a mechanical move.
- `src/routes/api/status.ts` exports a new pure wrapper
  `authorizedStatusApiHandler(access, options)`. A `null` access (no
  session) gets 401 `{ error: "unauthenticated" }`; a non-admin gets 403
  `{ error: "forbidden" }`; an admin gets the existing `getStatusApiHandler`
  result with the usual defaults. `AccountAccess` is imported as a
  type-only import, so the test never loads the auth or database code.
- The GET `/api/status` route handler now lazily imports `getAccountAccess`,
  reads the request headers, and passes the fresh database-backed access
  decision through the wrapper. Probe behavior, the 3 000 ms timeout, the
  response shape, and `/api/health` are untouched.
- `src/routes/api/status.test.ts` gained three cases: anonymous gets 401 and
  no probe runs; authenticated non-admin gets 403 and no probe runs; admin
  gets the unchanged 200 payload. The existing timeout and 503 cases are
  unchanged.

### Deviations

- None in behavior. The build needed the required environment variables, so
  a non-secret placeholder `.env.local` was created in the worktree (ignored
  by git via `*.local`) to let `pnpm build` run; it is not committed.
- The initial `pnpm build` failed only because those required varlock values
  were missing; the rerun with placeholders passed.

### Sibling overlap for the merge reviewer

- This branch starts from main and does not contain VG-039's `probeRedis`
  edit. The plan's citations were re-checked against the worktree's code on
  this branch and all matched, so the plan was executed as written. Expect a
  small textual overlap with VG-039 in `src/routes/api/status.ts` around
  `probeRedis`.

### Verification evidence

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/status.test.ts`
  — exit 0, 9 tests passed (3 new gate cases, 6 existing readiness cases).
- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/health.test.ts`
  — exit 0, 1 test passed.
- `pnpm lint` — exit 0 (oxlint and react-doctor, no issues).
- `pnpm build` — first attempt exit 1 (missing required varlock variables);
  after the non-secret `.env.local` placeholder, exit 0.
- `pnpm exec oxfmt src/lib/http-error.ts src/routes/api/chat.ts src/routes/api/status.ts src/routes/api/status.test.ts`
  — exit 0.

### Manual runtime checks (pending the developer's accept review)

These need a running app with Postgres, Redis, and a signed-in Discord
session, so they were not run in this automated session:

1. `curl -i http://localhost:5173/api/status` → 401 anonymous, 403 for a
   signed-in non-admin.
2. `curl -i http://localhost:5173/api/health` → 200 `{status: "healthy"}`.
3. Signed-in admin `/api/status` → 200 `{db, redis}` payload.
4. One chat message sent to confirm `/api/chat` still works after the
   `jsonError` move.
