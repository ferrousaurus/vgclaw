---
kind: program
title: "Work through the priority 9+ tickets"
scope: VG-001, VG-002, VG-003, VG-004, VG-011
supersedes: "docs/plans/00-all-tickets.md for these tickets only"
verified: 2026-12-21
---

# Work through the priority 9+ tickets

**Purpose:** scope, sequence, and govern one batch of ticket work — the four
tickets rated priority 9 or higher, plus VG-011 as their prerequisite.
**Reader:** the developer who approves the batch and reviews each lane, and
the sessions that execute it. **Verified:** 2026-12-21.

Need the map for the other 41 tickets? Read `docs/plans/00-all-tickets.md`.
This spec supersedes that file for the five tickets here, and only those.

## Contents

- [Overview](#overview)
- [1. Scope: four priority-9 tickets plus one prerequisite](#1-scope-four-priority-9-tickets-plus-one-prerequisite)
- [2. Decisions you made on 2026-12-21](#2-decisions-you-made-on-2026-12-21)
- [3. State of the batch](#3-state-of-the-batch)
- [4. Step 0: commit the corpus and fix the VG-046 collision](#4-step-0-commit-the-corpus-and-fix-the-vg-046-collision)
- [5. Every ticket passes through five stages](#5-every-ticket-passes-through-five-stages)
- [6. Policy defaults for VG-001 and VG-002](#6-policy-defaults-for-vg-001-and-vg-002)
- [7. Lanes and ordering](#7-lanes-and-ordering)
- [8. Verification per ticket](#8-verification-per-ticket)
- [9. Risks and rollback](#9-risks-and-rollback)
- [10. Governance](#10-governance)
- [11. Open points for the per-ticket specs](#11-open-points-for-the-per-ticket-specs)

## Overview

The batch is five tickets. Four carry priority 9 or higher: VG-001, VG-002,
VG-003, VG-004. The fifth, VG-011, is a priority-3 prerequisite that the
corpus's merge rules place before VG-001 (`docs/plans/00-all-tickets.md` §6,
rule 1).

**Action required:** approve this spec. Step 0 then commits the corpus, and
execution begins with VG-002, VG-011, and VG-003 in parallel lanes. Each
ticket gets a spec under `docs/specs/` that you review before its plan is
written — the pipeline you chose in decision D2.

**Essential qualifications:**

- **One migration, by developer edit.** VG-001's caps became per-user
  database values on 2026-12-21, so it touches `src/lib/db/schema.ts`; its
  migration lands with its lane, and it stays the only schema ticket in
  flight (VG-048 also touches the schema and serializes after the batch).
- **Your acceptance.** Lanes hand work back to you; only you set `accepted`.
- **Numbers are proposals.** The caps in §6 are defaults you may edit at any
  review point.

## 1. Scope: four priority-9 tickets plus one prerequisite

"Priority" reads the frontmatter `priority` field in `docs/tickets/`. Exactly
four tickets carry 9 or higher. Frontmatter verified 2026-12-21 in
`docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md`,
`docs/tickets/accepted/02-model-header-allowlist.md`,
`docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md`, and
`docs/tickets/accepted/04-throttled-transcript-persistence.md`.

| Ticket | Work                                                        | Priority | Urgency | Severity | Effort | Status  |
| ------ | ----------------------------------------------------------- | -------- | ------- | -------- | ------ | ------- |
| VG-001 | Per-user rate limit, spend cap, and stream cap on /api/chat | 10       | 9       | high     | M      | defined |
| VG-002 | Validate the X-Model header against a server allowlist      | 10       | 9       | high     | S      | defined |
| VG-003 | Fix the PokeAPI species-slug mismatch                       | 9        | 9       | high     | S      | defined |
| VG-004 | Throttle chat transcript persistence                        | 9        | 7       | high     | M      | defined |
| VG-011 | Make the Redis client fail fast and observable              | 3        | 2       | low      | S      | defined |

VG-011 joins the batch by your decision D1: the rate limiter in VG-001 builds
on the hardened client, and both cite `src/lib/redis/client.ts:4`
(`docs/tickets/accepted/11-redis-client-resilience.md:12`,
`docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:13`).

All five are `status: defined` with empty `dependencies`, so each is
plannable today.

## 2. Decisions you made on 2026-12-21

You answered six questions before this spec was written:

1. **D1 — VG-011 rides along.** Include it ahead of VG-001; the batch becomes
   five tickets.
2. **D2 — Specs first, then plans.** Each ticket gets
   `docs/specs/VG-NNN-slug.md` as your review point before its plan is
   written. The skill restructure in ticket VG-046 (VG-047 after Step 0)
   stays its own ticket. Update 2026-12-21: the developer chose to execute
   VG-047 before this batch's plans are written.
3. **D3 — VG-002 allowlist, reject with 400.** Validate `X-Model` against a
   zod enum of approved model ids; anything else returns HTTP 400. §6 seeds
   the list.
4. **D4 — VG-001 numbers proposed as defaults.** §6 proposes them; you edit
   them at review.
5. **D5 — Spec, then execute.** After you approve this spec, execution
   proceeds through the stages in §5.
6. **D6 — Step 0 commits and fixes VG-046.** Commit the corpus; renumber the
   newer colliding file to VG-047.

## 3. State of the batch

- **All plannable.** Five tickets, all `defined`, all with empty
  `dependencies` (verified in frontmatter, 2026-12-21).
- **Corpus uncommitted.** `git status` shows `docs/tickets/`, `docs/plans/`,
  and `.agents/skills/` untracked and `AGENTS.md` modified. Execution
  worktrees cannot see untracked files, so Step 0 is a hard prerequisite.
- **VG-046 collision.** Two files claim `id: VG-046`:
  `docs/tickets/accepted/46-docker-compose-aspire-free-dev.md` and
  `docs/tickets/46-replace-planning-skill-with-spec-pipeline.md`. Nothing
  else in the repo references either id (grep verified). Step 0 renumbers
  the newer spec-pipeline file to VG-047.
- **Superseded map.** `docs/plans/00-all-tickets.md` sequences all 45
  tickets. This spec supersedes it for the five tickets here; it remains the
  map for the other 41. Its §1 counts predate the VG-046 pair.
- **One schema ticket.** VG-001's scope grew on 2026-12-21: per-user caps
  stored in the database (developer edit). Its lane commits `migration.sql`
  and `snapshot.json` together; VG-048 also touches the schema and
  serializes after the batch.

## 4. Step 0: commit the corpus and fix the VG-046 collision

Run Step 0 once, before any lane starts:

1. **Renumber the colliding ticket.** Rename
   `docs/tickets/46-replace-planning-skill-with-spec-pipeline.md` to
   `docs/tickets/accepted/47-replace-planning-skill-with-spec-pipeline.md` and change
   its `id:` line to `VG-047`
   (`docs/tickets/46-replace-planning-skill-with-spec-pipeline.md:2`).
   Renumbering normally breaks the never-renumber rule in
   vgclaw-managing-tickets; the duplicate id and your decision D6 justify it
   this once.
2. **Keep that ticket honest.** Its timing claim — no `docs/plans/` and no
   `docs/specs/` exist yet — is stale: both now exist. Update the claim, and
   note that this batch pilots the two-stage pipeline it proposes
   (`docs/tickets/46-replace-planning-skill-with-spec-pipeline.md:32`).
3. **Commit the corpus.** Commit `docs/tickets/`, `docs/plans/`,
   `docs/specs/`, `.agents/skills/`, and the `AGENTS.md` modification in one
   commit. Worktrees are separate checkouts; untracked files are invisible
   to them.

## 5. Every ticket passes through five stages

One ticket at a time per lane. Specs and plans are written just in time —
immediately before the ticket runs — because merged lanes rewrite the code
later tickets cite (`docs/plans/00-all-tickets.md` §4).

1. **Evaluate and spec.**
   - Check the ticket's status is `defined` and no spec or plan exists for
     it yet.
   - Open every `files:` entry at its cited range. Where a citation drifted,
     use the current lines and update the ticket.
   - Confirm the problem still exists. Confirm every `## Verification` item
     runs as a command or an inspection. If not, stop and repair the ticket
     through vgclaw-managing-tickets — never spec around a broken ticket.
   - Load **vgclaw-chat-streaming** before spec'ing Lane A tickets, which
     touch `src/routes/api/chat.ts` or `src/lib/chats/*`.
   - Write `docs/specs/VG-NNN-slug.md`: cited current behavior, the required
     end state mirroring the ticket's acceptance criteria, the §6
     constraints, and answers to the §11 open points.
2. **You review the spec.** Approve it, or edit it — the §6 numbers belong
   to you. Batch several spec reviews together if you prefer. The plan waits
   for your approval.
3. **Plan.** Write `docs/plans/VG-NNN-slug.md` from
   `.agents/skills/vgclaw-spec-to-plan/references/plan-template.md`.
   Re-open the spec's citations; if the code drifted since the spec, the
   spec goes back through stage 1. Pick the focused verification commands
   from §8.
4. **Execute.** One worktree per ticket — `opencode.worktree_create` plus
   `opencode.session.move`, per vgclaw-executing-plan. Set the ticket
   `in-progress` when execution begins. A wrong plan mid-execution stops for
   revision, never improvisation.
5. **Verify and hand back.** Run the plan's exact commands. Set `completed`
   only when every command passed. A failure is repaired in the same lane
   and the exact commands are re-run for fresh evidence. Hand back the diff
   and completion log; `accepted` is your manual act, on your explicit
   instruction (vgclaw-reviewing-lanes).

## 6. Policy defaults for VG-001 and VG-002

These are proposals under decision D4. Edit any of them at any review point;
the per-ticket specs follow.

- **VG-002 allowlist:** one entry — `ENV.OPENROUTER_DEFAULT_MODEL`
  (`.env.schema:11`). The shipped client sends nothing else
  (`docs/tickets/accepted/02-model-header-allowlist.md:20`), so behavior is
  unchanged. Add model ids later by editing the server-side allowlist.
- **VG-001 caps are per-user database values (developer edit, 2026-12-21):**
  the three numbers below are the defaults for a user with no override;
  admins may set each user's caps. See
  `docs/specs/VG-001-chat-rate-limiting-and-spend-caps.md`.
- **VG-001 rate:** 10 requests per minute per user, as a token bucket with
  capacity 10 refilled at 10 per minute, keyed on `access.id` and checked
  before body parsing
  (`docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:29`). Chat is
  human-paced: a burst of 10 is tolerated; more than 10 per minute is a
  script.
- **VG-001 spend cap:** $5.00 per user per day on OpenRouter. The default
  model is free (`.env.schema:11`) and the D3 allowlist blocks paid models,
  so this cap is a backstop for future allowlist growth, not the primary
  control.
- **VG-001 concurrency:** 2 active SSE streams per user — one conversation
  plus one retry. More is a script or a leak.

## 7. Lanes and ordering

Three lanes, disjoint write scopes. Different lanes run in parallel
worktrees; one ticket at a time inside a lane.

| Lane                    | Write scope                                                                                                             | Queue in run order       | Starts             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------ |
| A — chat server         | `src/routes/api/chat.ts`, `src/lib/chats/*`, `src/components/chat/ChatSession.tsx` (VG-002 only)                        | VG-002 → VG-001 → VG-004 | VG-002 immediately |
| R — Redis               | `src/lib/redis/client.ts`                                                                                               | VG-011                   | immediately        |
| G — species and selects | `src/lib/teams/champions-species.ts`, `src/components/PokemonMoveSelect.tsx`, `src/components/PokemonAbilitySelect.tsx` | VG-003                   | any time           |

**One cross-lane rule:** VG-001 starts only after VG-011 has completed and
merged, because the rate limiter builds on the hardened client
(`docs/plans/00-all-tickets.md` §6, rule 1).

**In-lane order, Lane A:** VG-002 first because it is effort S and
independent. VG-001 next, once VG-011 lands. VG-004 last because it rewrites
the `persistChatStream` call sites the first two tickets edit around
(`docs/tickets/accepted/04-throttled-transcript-persistence.md:12-14`).

**No other shared files.** VG-002 cites
`src/components/chat/ChatSession.tsx`
(`docs/tickets/accepted/02-model-header-allowlist.md:13`); no other ticket in this
batch touches `src/components/chat/*`, so no conflict arises. Whether VG-002
needs that file at all is an §11 open point.

## 8. Verification per ticket

Focused checks only — never the full suite by default. Suites run as
`pnpm exec tsx --test --tsconfig tsconfig.app.json <files>`; the
`--tsconfig` flag is mandatory (`AGENTS.md`). Lint and format changed files
with `pnpm exec oxlint <files>` and `pnpm exec oxfmt <files>`. No ticket in
this batch restructures imports, so `pnpm build` runs only if a plan calls
for it.

- **VG-011:** a new unit test for the client's fail-fast construction and
  retry caps. Runtime check: boot with every env var except `REDIS_URL` and
  confirm a clear exit instead of a hang
  (`docs/tickets/accepted/11-redis-client-resilience.md:31`).
- **VG-002:** a new route test asserting HTTP 400 for an unlisted `X-Model`,
  following the existing pattern in `src/routes/api/status.test.ts`.
- **VG-001:** new unit tests for the limiter — bucket math, and keying on
  the session user, not the IP. Runtime check: burst requests from a test
  account and confirm the 429 with a retry window
  (`docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md:35`). This needs
  the Aspire stack per `README.md`.
- **VG-003:** a new regression test enumerating the punctuation-named
  species; existing suites `src/components/PokemonMoveSelect.test.tsx`,
  `src/components/PokemonAbilitySelect.test.tsx`, and
  `src/lib/pokeapi/bridge.test.ts`. Manual check: open the move select for
  Nidoran♀ in a running app
  (`docs/tickets/accepted/03-pokeapi-species-slug-mismatch.md:36-37`).
- **VG-004:** a new instrumented test asserting at most one save per 500 ms
  window plus one final flush; existing suites `src/lib/chats/stream.test.ts`
  (RUN_FINISHED ordering) and `src/lib/chats/history.test.ts`
  (`docs/tickets/accepted/04-throttled-transcript-persistence.md:34-35`).

## 9. Risks and rollback

- **Chat route churn.** Lane A edits `src/routes/api/chat.ts` three times.
  Just-in-time specs and the stage-1 drift check keep citations current, and
  each spec restates the streaming invariants it preserves
  (vgclaw-chat-streaming). VG-004 deliberately changes one invariant —
  per-chunk persistence — so its spec states the new guarantee explicitly.
- **Redis failure vs the limiter.** Whether /api/chat fails open or closed
  when Redis is down is an §11 open point for the VG-001 spec, not a decision
  made here.
- **Everything else is reversible.** One ticket, one worktree, one plan, one
  completion log. A bad lane is discarded with `opencode.worktree_remove`
  and the ticket stays `defined`. `main` receives only reviewed, merged
  lanes. VG-001's caps migration is the one exception to full
  reversibility: a bad migration blocks its lane, and the worktree is
  discarded with the ticket staying `defined`.

## 10. Governance

- **One ticket, one problem.** A discovery made mid-lane becomes a new
  `grooming` ticket, never a quiet addition.
- **Status flips.** The executing session may move a ticket
  `grooming → defined`, set `in-progress`, and set `completed` when the
  plan's verification passes. Only you set `accepted`, and only on your
  explicit instruction.
- **Repairs stay in-lane.** A failed verification is fixed in the same lane
  and the exact commands are re-run; a fresh lane never takes over.
- **Specs and plans change no status.** `in-progress` is set only when
  execution begins (vgclaw-executing-plan).

## 11. Open points for the per-ticket specs

Each item below is decided in the ticket's spec, which you review before its
plan is written (decision D2):

- **VG-001 — Redis outage behavior:** fail open (allow chat) or fail closed
  (reject) when Redis is unreachable.
- **VG-001 — 429 response shape:** how the retry window appears in the
  response body and headers.
- **VG-001 — spend tracking:** how cost is read from OpenRouter usage
  reporting, and what happens to an in-flight stream when the daily cap is
  hit.
- **VG-002 — client file:** whether `src/components/chat/ChatSession.tsx`
  needs any change, or the server alone enforces the allowlist.
- **VG-004 — throttle strategy:** a plain 500 ms window, or part/tool
  boundaries as additional flush points.
- **VG-011 — lazyConnect:** whether to adopt it so the health probe reports
  honestly at boot (`docs/tickets/accepted/11-redis-client-resilience.md:27`).
