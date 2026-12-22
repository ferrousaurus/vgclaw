---
kind: spec
ticket: VG-009
verified: 2026-12-21
---

# Gate /api/status behind admin or an internal listener

**Purpose:** review the plan to stop anonymous callers from reading the db/redis
readiness payload at `/api/status`, while keeping `/api/health` public for liveness.
**Reader:** the developer reviewing this spec, and the session that plans and executes
VG-009. **Verified:** 2026-12-21.

## Current behavior

- `src/routes/api/status.ts:93-104` — GET `/api/status` is registered with no session,
  admin, or token check. Any anonymous caller gets the full readiness response.
  (Drift: the ticket cites `src/routes/api/status.ts:72-86`; that range now covers the
  response assembly inside `getStatusApiHandler`, and the anonymous route handler sits
  at lines 93-104.)
- `src/routes/api/status.ts:66-91` — `getStatusApiHandler` runs the db and redis probes
  concurrently and returns 200 with `{status, app, db, redis}` when both are healthy, or
  503 otherwise. The probe timeout defaults to 3 000 ms (constant at
  `src/routes/api/status.ts:23`, applied at line 69) — the timing behavior the ticket
  flags as an oracle.
- `src/routes/api/status.ts:51-64` — probes import their clients lazily so liveness
  checks never load dependency clients.
- `src/routes/api/health.ts:3-20` — GET `/api/health` returns `{status: "healthy"}` with
  200, unauthenticated, by design. (Drift: the ticket cites `health.ts:12-18`; the
  handler is at lines 3-13 and the route block at 15-20.)
- The admin gate pattern already exists in the codebase:
  `src/lib/account-access.ts:23-54` — `getAccountAccess(headers)` resolves the session
  and re-reads the user row fresh from Postgres, returning `null` when there is no valid
  session. `src/routes/api/chat.ts:71-83` shows the repo's error convention built on it:
  401 `unauthenticated` for no session, 403 `pending` for unapproved users, using the
  shared `jsonError` helper (`src/routes/api/chat.ts:34-41`).
- No in-repo orchestrator consumes `/api/status`: neither `apphost.mts` nor
  `apphost.run.json` references a health or status endpoint, so adding a gate cannot
  break a repo-configured probe.

## Required end state

Mirror of the ticket's Resolution and Verification sections
(`docs/tickets/accepted/09-gate-api-status-endpoint.md`):

1. Anonymous GET `/api/status` is rejected with 401 (no session) or 403 (authenticated
   but not admin) (ticket Verification, first bullet; Resolution, "behind
   `getAccountAccess` admin").
2. Authenticated admin GET `/api/status` still returns the unchanged readiness payload
   and 200/503 semantics (Resolution; preserves today's shape from
   `src/routes/api/status.ts:76-90`).
3. GET `/api/health` stays public and returns 200 for liveness probes (Resolution, first
   sentence; Verification, second bullet).

The ticket offers two designs (admin gate, or internal-only port/token). This spec
settles on the admin gate: `getAccountAccess` + `isAdmin` is already implemented and
tested in the codebase (`src/lib/account-access.ts:7-13`, `src/lib/account-access.ts:23-54`),
and no internal consumer exists in the repo to need a token path.

## Constraints

- Authorization must come from `getAccountAccess`, never from session data alone —
  approval and admin grants only take effect on the fresh database read
  (`src/lib/account-access.ts:15-22`).
- Reuse the repo's JSON error convention (`jsonError`, `src/routes/api/chat.ts:34-41`)
  so the 401/403 bodies match `/api/chat`.
- Do not change the probe behavior, the 3 000 ms timeout, or the response shape —
  this ticket adds authorization only (scope limit; behavior is pinned at
  `src/routes/api/status.ts:23,66-91`).
- Do not touch `/api/health` or its tests beyond confirming it stays public.
- The gate may live in the route handler (`src/routes/api/status.ts:93-104`) or in an
  exported wrapper function around `getStatusApiHandler`; the existing test suite
  exercises the handler, so an exported wrapper keeps it unit-testable.

## Verification

- Extend `src/routes/api/status.test.ts` with cases for the gated path: anonymous request
  returns 401 and runs no probes; authenticated non-admin returns 403; admin gets today's
  200/503 payload unchanged. Run:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/status.test.ts`
- Run the liveness suite unchanged:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/routes/api/health.test.ts`
- Lint and format the changed files only:
  `pnpm exec oxlint src/routes/api/status.ts src/routes/api/status.test.ts` and
  `pnpm exec oxfmt src/routes/api/status.ts src/routes/api/status.test.ts`.
- Manual runtime checks, mirroring the ticket's Verification section:
  1. `curl -i http://localhost:5173/api/status` → 401 or 403.
  2. `curl -i http://localhost:5173/api/health` → 200 with `{status: "healthy"}`.
  3. Sign in as an admin and call `/api/status` from the browser session → 200 with the
     `{db, redis}` payload.
