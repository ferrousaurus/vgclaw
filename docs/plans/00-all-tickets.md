---
kind: program
title: "Evaluate and work through all tickets"
scope: VG-001 through VG-045
verified: 2026-12-21
---

# Program plan: evaluate and work through all tickets

This is a **program plan**, not a per-ticket execution plan. It sequences the
whole `docs/tickets/` corpus and sets the rules every ticket follows. The
per-ticket plans it calls for are written **just before each ticket runs**, to
`docs/plans/VG-NNN-slug.md`, from the planning template. They are not written
up front in bulk — see §4.

**Superseded (2026-12-21) for VG-001, VG-002, VG-003, VG-004, and VG-011**
by `docs/specs/00-priority-9-plus.md`, which sequences those tickets as the
next batch. This file remains the map for the other tickets. Its §1 counts
predate the VG-046 pair; the new spec's Step 0 renumbers the newer of that
pair to VG-047.

## 1. State of the corpus (verified 2026-12-21)

- 45 tickets, VG-001 through VG-045, in `docs/tickets/`.
- All 45 are `status: defined`. None are grooming, in-progress, completed, or
  accepted, so every ticket is plannable today.
- Every `dependencies` list is empty. Nothing formally blocks anything, so
  ordering comes from severity, priority, urgency, and shared files — not from
  the dependency field.
- All 45 use the legacy layout (`## Problem` / `## Resolution` /
  `## Verification`). Read `## Problem` as Description and `## Verification`
  as Acceptance Criteria. Do not retitle the legacy sections; new sections use
  the new names.
- `docs/plans/` did not exist before this file. No ticket has a plan.
- The corpus is new and uncommitted: `docs/tickets/` is untracked, `AGENTS.md`
  is modified, and `.agents/skills/` workflow skills are untracked. The
  tickets were written against this tree, so cited lines should match today.
  Drift only starts accruing once lanes begin merging.

| Dimension | Distribution |
| --- | --- |
| Severity | 10 high · 18 medium · 17 low |
| Category | 14 ui-ux · 13 functionality · 8 security · 7 performance · 3 infrastructure |
| Effort | 27 S · 18 M · none L |

## 2. Step 0 — before any lane starts

1. Commit the corpus: `docs/tickets/`, the `AGENTS.md` modification, and the
   untracked `.agents/skills/` workflow skills. Execution worktrees do not see
   uncommitted files, so this is a hard prerequisite, not hygiene.
2. Create `docs/plans/` (this file is its first entry).
3. Optional warmup: **VG-035** is a docs-only fix with zero file overlap — a
   low-risk first ticket to prove the worktree loop end to end.

## 3. Execution model — identical for every ticket

1. **Evaluate.** Run the per-ticket checklist in §5. If the ticket is wrong or
   a criterion is untestable, fix the ticket first
   (vgclaw-managing-tickets). Never plan around a broken spec.
2. **Plan.** Write `docs/specs/VG-NNN-slug.md` with vgclaw-ticket-to-spec,
   review it, then write `docs/plans/VG-NNN-slug.md` with vgclaw-spec-to-plan,
   describing the code as it is that day.
3. **Execute.** One ticket per worktree (`opencode.worktree_create` +
   `opencode.session.move`, per vgclaw-executing-plan). Set the ticket
   `in-progress` when execution begins.
4. **Verify.** Focused checks only — §7. Set `completed` only when every
   verification command in the ticket's plan passed.
5. **Accept.** Hand the lane back with its diff and completion log.
   `accepted` is the developer's manual act at a phase gate (§6). The AI never
   sets it, even when asked directly.

## 4. Why plans are written just-in-time

Execution rewrites the code the later tickets cite. VG-004 and VG-045 both
rewrite the `persistChatStream` call sites at `src/routes/api/chat.ts:118-133`
and `src/lib/chats/stream.ts:19-22`; VG-011 reworks
`src/lib/redis/client.ts:4` that VG-001 cites; Lane A touches
`src/routes/api/chat.ts` six times. A plan written today for a ticket that
runs twentieth would describe stale code. So: one plan at a time, written
immediately before its ticket executes, always against current lines.

## 5. Per-ticket evaluation checklist

Run before planning each ticket:

1. Status is `defined`, and `docs/plans/VG-NNN-slug.md` does not exist.
2. Open every `files:` entry at its cited range. If a citation has drifted,
   use the current lines in the plan and update the ticket's ranges.
3. Confirm the problem still exists and every `## Verification` item runs as
   a command or an inspection. If not, fix the ticket before planning.
4. Read each `related` ticket for shared context.
5. Load the matching skill before working: **vgclaw-chat-streaming** for
   anything touching `src/routes/api/chat.ts`, `src/lib/chats/*`, or chat
   streaming in the UI; **vgclaw-advisor-changes** for anything touching
   `src/lib/teams/advisor*` or the tool contract; check
   `docs/ai-advisor-tools.md` (advisor tickets) and `docs/ui-elements.md`
   (UI tickets — its `Panel.tsx` reference is obsolete; VG-035 repairs the
   doc's stale closing paragraph).

## 6. Lanes, ordering, and phase gates

### Lanes

Each lane owns a disjoint write scope. One ticket runs at a time inside a
lane; different lanes run in parallel worktrees. Queues are ordered by
priority/urgency, adjusted where tickets share call sites.

| Lane | Write scope (owner) | Queue, in run order |
| --- | --- | --- |
| A — Chat server | `src/routes/api/chat.ts`, `src/lib/chats/*` | VG-002 → VG-001 → VG-004 → VG-006 → VG-015 → VG-045 → VG-036 |
| B — Chat UI | `src/components/chat/*` | VG-023 → VG-025 → VG-026 → VG-027 → VG-028 → VG-030 → VG-033 → VG-034 |
| C — Redis & cache | `src/lib/redis/client.ts`, `src/lib/http-cache.ts` | VG-011 → VG-039 → VG-040 → VG-016 |
| D — Teams & editor | `src/lib/teams/server.ts`, `src/routes/teams/*`, `src/components/teams/PartySlotCard.tsx` | VG-005 → VG-038 → VG-043 → VG-044 → VG-031 → VG-042 |
| E — Theme & chrome | `src/components/utils/Theme*`, `src/styles/themes.css`, `index.html` | VG-022 → VG-032 → VG-029 |
| F — Advisor tools | `src/lib/teams/advisor-tools/*`, `src/lib/teams/advisor*.ts`, `src/lib/teams/stored-roster.ts` | VG-007 → VG-013 → VG-014 → VG-019 → VG-020 → VG-021 → VG-018 |
| G — Species & selects | `src/lib/teams/champions-species.ts`, `src/components/Pokemon*Select.tsx`, `src/components/HeldItemSelect.tsx` | VG-003 → VG-024 |
| H — Auth & admin | `src/lib/auth.ts`, `src/lib/admin/server.ts`, `src/routes/api/{auth,status,health}.ts`, `.env.schema` | VG-008 → VG-012 → VG-010 → VG-041 → VG-009 |
| I — Standalone | `src/lib/teams/showdown.ts`, `src/router.tsx`, `src/lib/queries.ts`, `docs/ui-elements.md` | VG-035 → VG-017 → VG-037 |

In-lane rationale worth knowing: VG-003 lands before VG-024 so the permanent
404s disappear before the placeholder copy is written for the transient ones;
VG-004 lands before VG-045 so the structured-error envelope wraps the throttle
VG-004 installs; VG-005 lands before VG-031 (same file,
`PartySlotCard.tsx`); VG-042 runs last in its lane because code-splitting
moves files the earlier tickets edit.

### Cross-lane merge-order rules

The `dependencies` field stays empty (tickets cite each other only via
`related`). These rules are tracked here instead:

1. **VG-011 before VG-001** — both cite `src/lib/redis/client.ts:4`; the rate
   limiter builds on the resilient client.
2. **Lane B completes before VG-042** — it code-splits
   `src/components/chat/index.tsx:18`, which Lane B edits throughout.
3. **VG-025 before VG-029** — both edit `src/routes/__root.tsx`.
4. **VG-024 before VG-037** — both edit `src/components/PokemonMoveSelect.tsx`.
5. **One schema ticket in flight at a time, globally** — VG-006, VG-010,
   VG-041, VG-043 all touch `src/lib/db/schema.ts`. Each commits
   `migration.sql` and `snapshot.json` together; migrations stack in merge
   order. Never let two lanes hold schema edits simultaneously.
6. `src/routes/teams/$teamId.tsx` is owned by Lane D; Lane B borrows it for
   VG-025 (lines 921–925) and VG-034 (lines 183–184). Serialize those
   specific tickets against Lane D's VG-044 and VG-042.

### Phase gates

Phases are **review checkpoints**, not execution walls — lanes may run ahead
when prerequisites demand it (VG-011 must land before VG-001 even though it
is low severity).

- **Gate 1 — high severity (10):** VG-001, VG-002, VG-003, VG-004, VG-005,
  VG-022, VG-023, VG-024, VG-025, VG-026. VG-011 rides along as the VG-001
  prerequisite. Exit: all completed → developer review session → developer
  sets `accepted`.
- **Gate 2 — medium (18):** VG-006, VG-007, VG-008, VG-013, VG-014, VG-015,
  VG-016, VG-027, VG-028, VG-029, VG-030, VG-031, VG-032, VG-033, VG-036,
  VG-037, VG-038, VG-043.
- **Gate 3 — low (17):** VG-009, VG-010, VG-011, VG-012, VG-017, VG-018,
  VG-019, VG-020, VG-021, VG-034, VG-035, VG-039, VG-040, VG-041, VG-042,
  VG-044, VG-045. VG-035 may run early (Step 0 warmup); VG-042 runs whenever
  Lane B finishes; VG-045 runs when Lane A reaches it.

## 7. Verification strategy

Focused checks per ticket — never the full suite by default.

- **Focused suites:** `pnpm exec tsx --test --tsconfig tsconfig.app.json
  <files>` — the `--tsconfig` flag is mandatory; without it JSX suites fail
  with "React is not defined". Known suites by lane, from the 28 existing
  test files:
  - A: `src/lib/chats/stream.test.ts`, `src/lib/chats/history.test.ts`
  - B: `src/components/chat/SuggestionButtons.test.tsx`, plus the suites of
    any touched component
  - C: `src/lib/http-cache.test.ts`
  - D: `src/lib/db/schema.test.ts`, `src/components/teams/PartySlotCard.test.tsx`
  - E: `src/lib/themes.test.ts`, `src/lib/theme/preference.test.ts`
  - F: the `src/lib/teams/advisor-tools/*.test.ts` suites (advisor-cache,
    reliability, repairs, suggest, legality-analysis, package-data,
    candidates-preview-metagame), `src/lib/teams/advisor-context.test.ts`,
    `src/lib/teams/advisor-suggest.test.ts`,
    `src/lib/teams/stored-roster.test.ts`
  - G: `src/lib/pokeapi/bridge.test.ts`, `src/lib/teams/name.test.ts`,
    `src/components/PokemonMoveSelect.test.tsx`,
    `src/components/PokemonAbilitySelect.test.tsx`,
    `src/components/HeldItemSelect.test.tsx`
  - H: `src/lib/db/schema.test.ts`, `src/routes/api/status.test.ts`,
    `src/routes/api/health.test.ts`
  - I: `src/lib/teams/showdown.test.ts`, `src/lib/query-keys.test.ts`
- **Lint:** `pnpm lint` (or `pnpm exec oxlint <changed files>`) whenever
  source changed. Format changed files with `pnpm exec oxfmt <files>`.
- **Build:** `pnpm build` when types or the build graph change — mandatory
  for VG-005, VG-036, VG-042 (they restructure imports and the bundle).
- **Migrations:** any step touching `src/lib/db/schema.ts` says so in its
  plan and commits `migration.sql` + `snapshot.json` together; watch for a
  new `drizzle/` folder on the next `pnpm dev`.
- **Runtime checks** that need the Aspire stack (`pnpm dev`, with the
  Discord and OpenRouter env per `README.md`): VG-001's manual 429 burst
  test, VG-022's theme-flash observation, VG-031's on-device tap check.
  Unit suites do not need containers.

## 8. Effort and schedule

- **AI-speed work:** 27 S tickets (roughly 1–3 hours each to plan, fix, and
  verify) + 18 M tickets (roughly 4–8 hours each) ≈ 3–5 weeks if executed
  strictly serially. Two or three concurrent lanes compress wall-clock to
  roughly 1.5–2.5 weeks. The chat-pipeline M tickets (VG-001, VG-004,
  VG-015, VG-045) and the schema tickets sit at the top of their band.
- **Human-gated work — this dominates the calendar:** 45 acceptance reviews
  (batched into the three phase-gate sessions above), three manual runtime
  checks, and the policy decisions the code needs: rate/spend/concurrency
  numbers (VG-001), allowlisted models (VG-002), the team-count cap
  (VG-044), and demotion rules (VG-010). Ask for each decision when its
  ticket is planned, not after it is coded.
- **Honest range:** about 2–4 weeks end to end at a sustainable pace,
  review bandwidth permitting. Coding is not the bottleneck; review is.

## 9. Risks and rollback

- **Drift.** Every merged lane stales later tickets' citations. Mitigation:
  just-in-time plans plus the §5 drift check on every ticket.
- **Migration stacking.** Four schema tickets serialize globally (rule 5
  above). A bad migration blocks its lane; each worktree is disposable
  (`opencode.worktree_remove`) and the ticket stays `defined`.
- **Chat pipeline churn.** Lane A rewrites the stream path six times. Each
  plan restates the streaming invariants it preserves (per
  vgclaw-chat-streaming); VG-004's plan states the new persistence invariant
  explicitly, since it deliberately changes one.
- **Advisor contract drift.** Lane F changes tool output semantics; plans
  respect `docs/ai-advisor-tools.md` and update that doc when behavior
  changes (VG-013 and VG-021 cite it directly).
- **Parallel merges.** Shared hotspots (`chat.ts`, `$teamId.tsx`,
  `__root.tsx`, `PokemonMoveSelect.tsx`, `schema.ts`) follow §6's rules;
  when in doubt, serialize.
- Everything is reversible except migrations: one ticket = one worktree, one
  plan, one completion log; `main` only receives reviewed, merged lanes.

## 10. Governance

- One ticket, one problem. Discoveries mid-lane become new `grooming`
  tickets, never quiet additions.
- The AI may move a ticket `grooming → defined`, set `in-progress`, and set
  `completed` when a plan's verification passes. Only the developer sets
  `accepted`.
- When a plan's verification fails, repair through the same lane — never a
  fresh one — and re-run the exact commands for fresh evidence.
