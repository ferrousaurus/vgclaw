---
kind: spec
ticket: VG-029
verified: 2026-12-21
---

# Set per-route document titles

**Purpose:** state what must be true so each route sets its own `document.title` and history
entries are distinguishable. **Reader:** the developer reviewing this spec, and the session that
plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **One static title everywhere.** Only the root route sets a title: `title: "VGClaw"` inside
  `head()` (`src/routes/__root.tsx:12-26`; the ticket cited 22-24, close to the current 14-25).
  No child route defines a `head()`.
- **The three routes.** Home `"/"` has no `head()` (`src/routes/index.tsx:41-43`); the teams list
  `"/teams"` has a loader but no `head()` (`src/routes/teams/index.tsx:16-20`); the team editor
  `"/teams/$teamId"` has a loader but no `head()`
  (`src/routes/teams/$teamId.tsx:253-259`).
- **HTML fallback casing is inconsistent.** `index.html` says `<title>vgclaw</title>`
  (`index.html:7`).
- **The team name is reachable but not from the route head today.** The editor loader is
  fire-and-forget: it warms `teamDetailOptions(params.teamId)` and swallows failures with
  `.catch(noop)` (`src/routes/teams/$teamId.tsx:254-257`), so loader data can be `undefined` or a
  failure status. The query data is a union: `ok` carries `team` with `name`
  (`src/lib/teams/server.ts:134-143`), while `unauthenticated`, `forbidden`, and
  `invalid_roster` carry no name (`src/lib/teams/server.ts:74-89,148`;
  options at `src/lib/queries.ts:73-78`).

## Required end state

- **Teams list title.** The `/teams` route shows "Teams · VGClaw". This mirrors the ticket
  Resolution's first title ("for the index" — grounded as the teams index route,
  `src/routes/teams/index.tsx:16-20`).
- **Team editor title.** The team editor route shows "`${teamName}` · VGClaw" when the loader
  holds an `ok` result with a team name (ticket Resolution; grounded data shape at
  `src/lib/teams/server.ts:134-143`).
- **Graceful fallback.** When the name is unavailable — loader resolved `undefined` after its
  caught failure, or a non-`ok` status — the title degrades to a sensible value instead of
  rendering "undefined". This mirrors the Verification bullet's "visit each route and check
  `document.title`".
- **Aligned fallback casing.** `index.html`'s fallback title casing matches "VGClaw" (ticket
  Resolution's third clause; `index.html:7`).
- **Distinguishable history.** Visiting each route sets the expected `document.title`, and
  history entries are distinguishable (ticket Verification bullet).

## Constraints

- **Root default stays.** The root route keeps its `head()` with the "VGClaw" default
  (`src/routes/__root.tsx:12-26`); child titles must win over it. The plan settles the exact
  `head()` merge mechanics TanStack Router uses here.
- **Keep the loader fire-and-forget.** The loader must not start blocking navigation to make the
  title available; the existing comments state the prefetch must not break the route
  (`src/routes/teams/$teamId.tsx:254-255`, `src/routes/teams/index.tsx:17-18`). A missing name
  falls back rather than delaying the title.
- **Edit routes, not generated code.** Change route files under `src/routes/`; never edit
  `src/routeTree.gen.ts` (repo AGENTS.md).
- **Open decision for spec review.** The ticket says "Teams · VGClaw" for "the index", and the
  code has two index routes: the home menu `"/"` (`src/routes/index.tsx:41-43`) and the teams
  list `"/teams"`. The spec assigns the new title to `/teams`; whether `"/"` also gets its own
  title is left to the developer's review — by default `"/"` keeps the root "VGClaw".
- **Scope limit.** One ticket, one problem: titles. No route behavior changes.

## Verification

- **Focused suites.** No route-component suites exist today (the only route tests are API tests:
  `src/routes/api/status.test.ts`, `src/routes/api/health.test.ts`). If the plan adds one for
  `head()` output, run it in the required form (the `--tsconfig` flag is mandatory):
  `pnpm exec tsx --test --tsconfig tsconfig.app.json <added test files>`
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>`.
- **Manual runtime check** (mirrors the ticket Verification bullet): visit `/`, `/teams`, and a
  team editor route; confirm `document.title` on each, confirm the editor shows the team name,
  and open browser history to confirm entries are distinguishable.
