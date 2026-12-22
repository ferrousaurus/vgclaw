---
ticket: VG-020
title: "Preserve the underlying error cause in roster normalization failures"
---

## Goal

Roster normalization failures are diagnosable: each `RosterNormalizationError`
carries its underlying cause — network failure, unknown reference, or kind
mismatch — via `error.cause`, the only caller logs it server-side, the
user-facing message keeps its current conservative shape, and a unit test
distinguishes two causes. Mirrors the ticket's Resolution and Verification
(`docs/tickets/accepted/20-stored-roster-error-cause.md:22-25`).

## Current behavior

As spec'd and verified 2026-12-21 in
`docs/specs/VG-020-stored-roster-error-cause.md`:

- In `normalizeStoredRoster`, each lookup runs in a `try`/`catch` that rethrows
  `RosterNormalizationError` with one conservative text, "Slot N: unable to
  resolve the saved <field>. Its reference data may be unavailable or
  unsupported. The team was not changed." (`src/lib/teams/stored-roster.ts:38-44`).
  Every cause collapses into that message.
- `normalizeReference` throws four distinct plain errors today: "Reference kind
  mismatch." (`src/lib/teams/stored-roster.ts:88`), "Reference lookup failed."
  (`src/lib/teams/stored-roster.ts:96`), "Unsupported reference URL."
  (`src/lib/teams/stored-roster.ts:103`), and "Unknown saved reference."
  (`src/lib/teams/stored-roster.ts:108`); a failing resolver rejects on top of
  these. None of them reach the caller or a log.
- Lookups are memoized in a `lookups` map (`src/lib/teams/stored-roster.ts:25`,
  `src/lib/teams/stored-roster.ts:33-37`), so a second slot referencing the
  same broken value reports the identical text with no new information.
- The only caller, `getTeam`, catches `RosterNormalizationError` and returns
  `{ status: "invalid_roster", message: error.message }`
  (`src/lib/teams/server.ts:144-148`); the cause is never logged.

## Implementation steps

1. **Attach the cause in the rethrow** in `src/lib/teams/stored-roster.ts:40-44`:
   construct the error with the error-options second argument —
   `new RosterNormalizationError(<same message>, { cause: error })` — keeping
   the message text byte-identical. Why: the spec's "at minimum via
   `error.cause`"; the app tsconfig targets ES2023 so `ErrorOptions` is typed
   (`tsconfig.app.json:5-6`), and the repo already uses the pattern
   (`src/lib/chats/limits.ts:23-24`).
2. **Keep the pinned error contract.** `RosterNormalizationError` stays a plain
   subclass with the default `Error` name, and the eslint-disable comment that
   documents it stays (`src/lib/teams/stored-roster.ts:71-72`); the test pin
   `{ name: "Error" }` (`src/lib/teams/stored-roster.test.ts:160-161`) must
   keep passing. Why: spec constraint.
3. **Keep memoization semantics.** The `lookups` map
   (`src/lib/teams/stored-roster.ts:25`, `src/lib/teams/stored-roster.ts:33-37`)
   still deduplicates resolution; each slot's catch now wraps the memoized
   rejection with its cause attached, so a second slot with the same broken
   value reports the same conservative text and the same cause. Why: the spec
   constraint that cause preservation must not change resolution semantics.
4. **Log the cause server-side in the only caller.** In `getTeam`'s catch
   (`src/lib/teams/server.ts:144-148`), before returning `invalid_roster`, log
   the normalization failure through `console.error` with the wrapper message
   and the cause's message. The returned `{ status, message }` stays identical.
   Why: the spec requires the cause in server logs; the server-fn handler runs
   server-side only, so the log lands in the server console and the user-facing
   copy stays conservative.
5. **Add the two-cause test** in `src/lib/teams/stored-roster.test.ts`,
   following the existing rejection fixtures (`:155-163`): one case drives
   `normalizeReference` to its "Unknown saved reference." branch
   (`src/lib/teams/stored-roster.ts:106-108`) with an unknown non-URL name, and
   another passes a fake `PokeApiResourceResolver` that throws a network-style
   rejection; assert both rejections still satisfy the pinned
   `{ name: "Error" }` contract and that `error.cause` distinguishes them — the
   unknown-reference case's cause message is `"Unknown saved reference."`, the
   network case's cause is the resolver's rejection. Why: the ticket's
   Verification asks for exactly two distinguishable causes.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/stored-roster.test.ts`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm exec oxlint src/lib/teams/stored-roster.ts src/lib/teams/stored-roster.test.ts src/lib/teams/server.ts`
- `pnpm exec oxfmt` on the changed files.
- Manual check in `pnpm dev`: open a legacy team with a broken reference (the
  `getTeam` path, `src/lib/teams/server.ts:144-148`). The editor shows the
  conservative message, and the server log carries the underlying cause.

## Rollback and risks

- **Revert** is dropping the `{ cause }` option and the log line, and deleting
  the new test cases. The resolution rules in `normalizeReference`
  (`src/lib/teams/stored-roster.ts:74-111`) are never touched, and
  `normalizeStoredRoster` stays read-only (`src/lib/teams/stored-roster.ts:13`).
- **Risk: log noise or sensitive resolver internals in logs.** Keep the log
  line to the wrapper message plus the cause's message, not a full object dump.
- **Risk: log volume.** `getTeam` runs per team open, but the log fires only on
  a normalization failure, so steady-state volume is unchanged.
- **Follow-up:** if a richer diagnostics surface is wanted later (cause
  taxonomy in the API response), file a new ticket; this plan keeps the
  response contract unchanged.

## Completion log

Completed 2026-12-21 in worktree
`/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-020-stored-roster-error-cause`
on branch `VG-020-stored-roster-error-cause`.

What changed:

- `src/lib/teams/stored-roster.ts`: the catch in `normalizeStoredRoster` now
  takes the caught error and passes it as `{ cause }` to
  `RosterNormalizationError`, with the message text unchanged. The error class,
  its `Error` name, the eslint-disable comment, and the memoized lookups map
  were not changed.
- `src/lib/teams/server.ts`: `getTeam`'s `RosterNormalizationError` catch now
  logs the wrapper message and the cause's message through `console.error`
  before returning the same `{ status: "invalid_roster", message }` value.
- `src/lib/teams/stored-roster.test.ts`: added a two-cause test asserting that
  an unknown saved reference and a resolver network rejection both reject with
  the pinned `{ name: "Error" }` contract and the same conservative wrapper
  message, while `error.cause` distinguishes them ("Unknown saved reference."
  versus "network down").

Deviations: none from the implementation steps. The plan and spec were copied
into the worktree from the main checkout and committed with the work. The
manual `pnpm dev` check was skipped because this environment has no container
runtime or Discord credentials to start the app; the server log line itself was
not exercised interactively.

Verification evidence:

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/stored-roster.test.ts`
  — exit 0, 10 tests passed (including the new cause test).
- `pnpm exec oxlint src/lib/teams/stored-roster.ts src/lib/teams/stored-roster.test.ts src/lib/teams/server.ts`
  — exit 0.
- `pnpm exec oxfmt src/lib/teams/stored-roster.ts src/lib/teams/stored-roster.test.ts src/lib/teams/server.ts`
  — exit 0; test and lint commands were re-run after formatting and still
  exited 0.
- Manual check in `pnpm dev`: skipped (not runnable here; no container runtime
  or Discord OAuth credentials).
