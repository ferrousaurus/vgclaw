---
ticket: VG-029
title: "Set per-route document titles"
---

## Goal

Each route sets its own `document.title`: the teams list shows
"Teams · VGClaw", the team editor shows "`${teamName}` · VGClaw" when the
loader holds an `ok` result with a name and degrades to a sensible fallback
otherwise, the `index.html` fallback casing matches "VGClaw", and history
entries become distinguishable.

## Current behavior

Verified 2026-12-21 against `docs/specs/VG-029-per-route-document-titles.md`;
every cited line matches the code today.

- **One static title everywhere.** Only the root route sets a title:
  `title: "VGClaw"` inside `head()` (`src/routes/__root.tsx:12-26`). No child
  route defines a `head()`.
- **The three routes.** Home `"/"` has no `head()`
  (`src/routes/index.tsx:41-43`); the teams list `"/teams"` has a loader but
  no `head()` (`src/routes/teams/index.tsx:16-20`); the team editor
  `"/teams/$teamId"` has a loader but no `head()`
  (`src/routes/teams/$teamId.tsx:253-259`).
- **HTML fallback casing is inconsistent.** `index.html` says
  `<title>vgclaw</title>` (`index.html:7`).
- **The team name is reachable but not from the route head today.** The editor
  loader is fire-and-forget: it warms `teamDetailOptions(params.teamId)` and
  swallows failures with `.catch(noop)` (`src/routes/teams/$teamId.tsx:254-257`),
  so loader data can be `undefined` or a failure status. The query data is a
  union: `ok` carries `team` with `name` (`src/lib/teams/server.ts:134-143`),
  while `unauthenticated`, `forbidden`, and `invalid_roster` carry no name
  (`src/lib/teams/server.ts:74-89,148`; options at
  `src/lib/queries.ts:73-78`).
- **Merge mechanics, verified in the installed router.** `head()` receives
  `ctx.match` whose `loaderData` is the loader result (router-core
  `route.d.ts:300-308`), and the head builder scans each matched route's meta
  deepest-first, taking the first `title` it finds
  (`node_modules/@tanstack/react-router/dist/esm/headContentUtils.js:9-22`).
  So a child route's `title` wins over the root's "VGClaw", and the root's
  other meta (charSet, viewport) is kept.

## Implementation steps

1. **Add the title helper.** New `src/lib/teams/title.ts` exporting
   `getTeamEditorTitle(data)` — takes the loader data (typed structurally as
   `{ status: string; team?: { name: string } } | undefined`, so the route
   needs no server-function import) and returns
   `` `${data.team.name} · VGClaw` `` when `data?.status === "ok"` and
   `data.team.name` is a non-empty string, otherwise `"Team · VGClaw"`.
   Why a helper: the fallback decision lives in one tested place, and route
   files stay thin. Fallback decision (settled): `"Team · VGClaw"` — it
   parallels the "Teams · VGClaw" pattern and never renders "undefined",
   which the spec's graceful-fallback criterion forbids. An empty name
   degrades to the fallback too.

2. **Title the teams list.** In `src/routes/teams/index.tsx` (Route options at
   16-20), add `head: () => ({ meta: [{ title: "Teams · VGClaw" }] })`. Why:
   the ticket Resolution's first title, grounded by the spec to this route.
   Keep the loader and its fire-and-forget comment unchanged.

3. **Title the team editor.** In `src/routes/teams/$teamId.tsx` (Route options
   at 253-259), add
   `head: ({ match }) => ({ meta: [{ title: getTeamEditorTitle(match.loaderData) }] })`.
   Why: `match.loaderData` is the caught loader result — the `ok` union with a
   name, a non-`ok` status, or `undefined` after a swallowed failure — so the
   helper covers every case without touching the loader. The loader stays
   fire-and-forget exactly as at 254-257 (spec constraint: no blocking
   navigation to make the title available).

4. **Leave the home route titleless.** Do not add a `head()` to
   `src/routes/index.tsx`; `"/"` keeps the root default "VGClaw".
   Decision (settled — the spec left this open): the ticket Resolution names
   one index title, and the spec grounded it to the teams index route; the
   home route is the branded front menu (wordmark `VGCLAW` at
   `src/routes/index.tsx:12`) where the app name alone is the correct title,
   it already differs from "Teams · VGClaw" so history stays distinguishable,
   and giving `/` its own `head()` would duplicate the root default with no
   reader benefit.

5. **Align the HTML fallback casing.** In `index.html:7`, change
   `<title>vgclaw</title>` to `<title>VGClaw</title>`. Why: the ticket
   Resolution's third clause; the fallback only shows before router hydration.

6. **Add the helper suite.** New `src/lib/teams/title.test.ts` asserting:
   `{ status: "ok", team: { name: "Reds" } }` → `"Reds · VGClaw"`;
   `undefined` → `"Team · VGClaw"`; `{ status: "forbidden" }` → fallback;
   `{ status: "invalid_roster", message: "..." }` → fallback; and
   `{ status: "ok", team: { name: "" } }` → fallback.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/title.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — route files changed and `routeTree.gen.ts` regenerates, so
  the build graph is affected.
- `pnpm exec oxfmt src/lib/teams/title.ts src/lib/teams/title.test.ts src/routes/teams/index.tsx 'src/routes/teams/$teamId.tsx' index.html`
- Manual runtime check (mirrors the ticket Verification bullet): visit `/`,
  `/teams`, and a team editor route; confirm `document.title` on each —
  "VGClaw", "Teams · VGClaw", and "`${teamName}` · VGClaw". Open a team editor
  link for an id that fails (signed-out or nonexistent team) and confirm the
  title degrades to "Team · VGClaw" rather than "undefined". Open browser
  history and confirm the entries are distinguishable.

## Rollback and risks

- **Revert path.** Restore `src/routes/teams/index.tsx`,
  `src/routes/teams/$teamId.tsx`, `index.html`, and delete
  `src/lib/teams/title.ts` plus its suite. `src/routeTree.gen.ts` regenerates;
  never hand-edit it (repo AGENTS.md).
- **Risk: title lags the data.** `head()` reads `match.loaderData`; if a
  navigation path ever renders before the caught loader result lands, the
  title shows the fallback and updates when the match re-renders. The manual
  check decides; if the name never appears on a real path, file a follow-up
  ticket rather than making the loader blocking (spec constraint).
- **Risk: merge semantics.** The deepest-first title behavior is verified in
  the installed router version (see Current behavior); a router upgrade could
  change it. `pnpm build` plus the manual check catches that.
- **Follow-ups worth filing:** none identified; route behavior is unchanged
  by design.

## Completion log (2026-12-21)

**What changed.**

- Added `src/lib/teams/title.ts` with `getTeamEditorTitle`, which returns
  `` `${name} · VGClaw` `` for an `ok` result with a non-empty team name and
  `"Team · VGClaw"` otherwise.
- Added `head()` to the teams list route (`src/routes/teams/index.tsx`) with
  the title `"Teams · VGClaw"`.
- Added `head()` to the team editor route (`src/routes/teams/$teamId.tsx`),
  passing `match.loaderData` to `getTeamEditorTitle`.
- Left the home route `"/"` without a `head()` so it keeps the root default
  `"VGClaw"`.
- Changed `index.html`'s fallback title from `"vgclaw"` to `"VGClaw"`.
- Added `src/lib/teams/title.test.ts` covering the five cases in step 6.
- Set the ticket to `completed`.

**Deviations and why.**

- In both route files, `head` is placed after `loader` (instead of directly
  after `createFileRoute` as shown in the plan's step text). `pnpm lint` runs
  react-doctor, whose `tanstack-start-route-property-order` rule rejects
  `head` before `loader`; the loader and its fire-and-forget comments are
  unchanged.
- `getTeamEditorTitle` takes an optional parameter (`data?: ...`) instead of
  an explicit `| undefined` parameter type. `pnpm lint`'s
  `unicorn/no-useless-undefined` rejects calling it with a literal
  `undefined`; calling it with no argument covers the missing-loader-data
  case with the same behavior.
- In the `invalid_roster` test case, the result object is stored in a local
  variable before being passed to the helper. This avoids TypeScript's
  excess-property check on the extra `message` field while keeping the
  helper's structural input type as planned.
- Created a gitignored `.env.local` containing non-secret placeholder values
  for the required varlock variables so `pnpm build` could run. It is not
  committed.
- `src/routeTree.gen.ts` did not need to change.

**Verification evidence.**

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/title.test.ts`
  — exit 0, 5 tests pass.
- `pnpm lint` — exit 0 (`oxlint && react-doctor`, no issues). The first run
  failed on `unicorn/no-useless-undefined` and route property order; both
  were fixed and the command re-run.
- `pnpm build` — exit 0. The first run failed on TypeScript's excess-property
  check in the test file; after the test fix the build failed on missing
  required varlock variables; after creating the placeholder `.env.local` the
  build passed on the final code.
- `pnpm exec oxfmt src/lib/teams/title.ts src/lib/teams/title.test.ts src/routes/teams/index.tsx 'src/routes/teams/$teamId.tsx' index.html`
  — exit 0.
- Manual runtime check (browser titles on `/`, `/teams`, a team editor route,
  a failing team id, and distinguishable browser history): pending the
  developer's accept review.
