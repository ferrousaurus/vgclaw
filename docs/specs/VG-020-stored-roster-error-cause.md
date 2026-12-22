---
kind: spec
ticket: VG-020
verified: 2026-12-21
---

# Preserve the underlying error cause in roster normalization failures

**Purpose:** make roster normalization failures diagnosable by preserving why a lookup failed — network error, unknown reference, or kind mismatch — instead of collapsing every cause into one generic message. **Reader:** the developer reviewing this spec, and the session that plans and executes the ticket. **Verified:** 2026-12-21.

## Current behavior

- **One generic message swallows every cause.** In `normalizeStoredRoster`, each lookup runs in a `try`/`catch` that rethrows `RosterNormalizationError` with the same conservative text: "Slot N: unable to resolve the saved <field>. Its reference data may be unavailable or unsupported. The team was not changed." (`src/lib/teams/stored-roster.ts:38-44`). The ticket cites lines 36-41; the catch now sits at lines 38-44, behavior unchanged.
- **The underlying causes are distinct today, then discarded.** `normalizeReference` throws four different rejections: "Reference kind mismatch." (`src/lib/teams/stored-roster.ts:88`), "Reference lookup failed." (`src/lib/teams/stored-roster.ts:96`), "Unsupported reference URL." (`src/lib/teams/stored-roster.ts:103`), and "Unknown saved reference." (`src/lib/teams/stored-roster.ts:108`). None reach the caller or any log.
- **A memoized failure repeats with no new information.** Lookups are memoized in a `lookups` map (`src/lib/teams/stored-roster.ts:25`, `src/lib/teams/stored-roster.ts:33-37`), so a second slot referencing the same broken value reports the identical text. Supporting legacy teams means guessing between a transient network problem and a permanent one.
- **No server-side logging exists.** The only caller, `getTeam`, catches `RosterNormalizationError` and returns `{ status: "invalid_roster", message: error.message }` (`src/lib/teams/server.ts:144-148`); the cause is never logged.

## Required end state

- **The cause is preserved and distinguishable.** The underlying reason — network failure, unknown reference, or kind mismatch — is attached to the `RosterNormalizationError`, at minimum via `error.cause`, and logged server-side (mirrors the ticket's Resolution).
- **User-facing copy stays conservative.** The message shown to the user can keep its current shape; the logs carry the cause (mirrors the ticket's Resolution).
- **A unit test distinguishes two causes.** Causing a lookup to reject with "unknown reference" versus a network failure asserts that the logged or attached cause tells them apart (mirrors the ticket's Verification).

## Constraints

- **Keep the pinned error contract.** `RosterNormalizationError` must keep the default `Error` name: `src/lib/teams/stored-roster.ts:71-72` documents that `stored-roster.test.ts` pins `{ name: "Error" }` on the rejection (see `src/lib/teams/stored-roster.test.ts:160-161`).
- **Keep the memoization.** The `lookups` map (`src/lib/teams/stored-roster.ts:25`, `src/lib/teams/stored-roster.ts:33-37`) deduplicates resolution; attaching a cause must not change resolution semantics.
- **Read-only translation.** `normalizeStoredRoster` never writes data (`src/lib/teams/stored-roster.ts:13`); this ticket adds cause preservation and logging only, with no persistence changes.
- **One ticket, one problem.** Do not change the resolution rules in `normalizeReference` (`src/lib/teams/stored-roster.ts:74-111`); only surface what they already throw.

## Verification

- **Focused suite:** extend `src/lib/teams/stored-roster.test.ts` with the two-cause case, then run:

  ```bash
  pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/stored-roster.test.ts
  ```

  The `--tsconfig` flag is mandatory (see the AGENTS.md verification notes).
- **Lint and format:** run `pnpm exec oxlint src/lib/teams/stored-roster.ts src/lib/teams/stored-roster.test.ts` and `pnpm exec oxfmt` on the changed files.
- **Manual check:** in `pnpm dev`, open a legacy team with a broken reference (`src/lib/teams/server.ts:144-148` drives this path). The editor shows the conservative message, and the server log carries the underlying cause.
