---
id: VG-047
name: "Replace vgclaw-planning-tickets with vgclaw-ticket-to-spec and vgclaw-spec-to-plan"
description: "Planning is one skill that goes straight from a ticket to an implementation plan, fusing code investigation with execution strategy and leaving no reviewable artifact in between. Replace it with a two-stage pipeline: vgclaw-ticket-to-spec grounds a ticket into a spec under docs/specs/, then vgclaw-spec-to-plan turns that spec into the plan. The program at docs/plans/00-all-tickets.md routes every per-ticket plan through this skill, so the switch should land before the first lane starts planning."
category: infrastructure
severity: low
priority: 5
urgency: 6
effort: M
status: completed
files:
  - .agents/skills/vgclaw-planning-tickets/SKILL.md:1-35
  - .agents/skills/vgclaw-planning-tickets/references/plan-template.md:1-35
  - .agents/skills/vgclaw-executing-plan/SKILL.md:10-10
  - .agents/skills/vgclaw-executing-plan/SKILL.md:26-26
  - .agents/skills/vgclaw-executing-plan/SKILL.md:45-45
  - docs/plans/00-all-tickets.md:60-62
related: []
dependencies: []
---

## Description

One skill, `vgclaw-planning-tickets`, owns the entire gap between a `defined` ticket and an executable plan (`.agents/skills/vgclaw-planning-tickets/SKILL.md:1-35`). Its Process (lines 16-23) reads the ticket end to end, opens every cited file at its line range, reads related and dependency tickets, picks verification, and writes `docs/plans/VG-NNN-slug.md` from `references/plan-template.md` — all in a single pass. Investigation (what the code does today) and strategy (how to change it) are fused; between the ticket and the finished plan there is no artifact a reviewer can check on its own. The skill also sets a writing standard (lines 25-27): plans are documentation and must be written in the ISO 24495-* plain-language format.

Replace it with two skills and a grounded spec between them:

- `vgclaw-ticket-to-spec` takes a ticket whose status is `defined` (legacy `open` counts; `grooming` does not) with every `dependencies` id `completed` or `accepted` — actually done, not just marked done — and writes `docs/specs/VG-NNN-slug.md`, same number and slug as the ticket. It inherits the investigation: open every `files` entry at its cited range and record current behavior with citations, noting drift; read `related` tickets for context; read `docs/ai-advisor-tools.md` or `docs/ui-elements.md` first when the ticket touches the advisor tool contract or the Emerald UI. The spec states the required end state (mirroring the ticket's acceptance criteria) and the constraints the implementation must respect. A wrong ticket — the bug does not reproduce, a criterion is untestable — stops here for repair via vgclaw-managing-tickets; never spec around a broken ticket.
- `vgclaw-spec-to-plan` takes a current spec and writes `docs/plans/VG-NNN-slug.md` from the plan template, which moves to this skill's `references/`. It re-opens the spec's cited lines; if the code has drifted, the spec goes back through vgclaw-ticket-to-spec. It picks the focused verification commands per AGENTS.md — the `--tsconfig tsconfig.app.json` flag is mandatory, and never the full suite by default — and produces the ordered steps, verification, and rollback sections.

The old skill's rules must survive the split, each in exactly one new skill: current-behavior claims cite a file and line range (Grounding rules, lines 29-35); an out-of-scope discovery becomes a new `grooming` ticket, not a quiet addition; a step touching `src/lib/db/schema.ts` calls out that `migration.sql` and `snapshot.json` are generated and committed together; neither skill changes ticket status — `in-progress` is set only when execution begins (vgclaw-executing-plan); and the ISO 24495-* writing standard (lines 25-27) lands in each new skill for its own artifact, because a spec is documentation exactly like a plan. The old skill's three preconditions (lines 10-14) also split by stage: the ticket-status and dependency checks belong to vgclaw-ticket-to-spec; the existing-plan rule (line 14) belongs to vgclaw-spec-to-plan.

Four pointers route work into the old skill, and each must name the right stage of the new pipeline: three in `vgclaw-executing-plan/SKILL.md` (lines 10, 26, 45) and the program plan's Plan step (`docs/plans/00-all-tickets.md:60-62`), which writes every per-ticket plan from the old template path. The program plan writes each plan just-in-time because merged lanes stale later citations (lines 72-80); the same rule governs specs — write a ticket's spec immediately before its plan, never in bulk up front. No per-ticket plan or spec exists yet (`docs/plans/` holds only the program plan), so the switch lands cleanest before the first lane starts.

## Evidence

- `.agents/skills/vgclaw-executing-plan/SKILL.md:10` — "A plan exists at `docs/plans/VG-NNN-slug.md` for the ticket. If not, plan first with vgclaw-planning-tickets."
- `.agents/skills/vgclaw-executing-plan/SKILL.md:26` — "If the code has drifted, stop and send the plan back through vgclaw-planning-tickets."
- `.agents/skills/vgclaw-executing-plan/SKILL.md:45` — "If the plan is wrong mid-execution, stop and revise it through vgclaw-planning-tickets. Do not improvise around a broken plan."
- `docs/plans/00-all-tickets.md:60-62` — "**Plan.** Write `docs/plans/VG-NNN-slug.md` from `.agents/skills/vgclaw-planning-tickets/references/plan-template.md`, describing the code as it is that day."
- Repo-wide, the only other mention of the old skill is the `name:` line of its own SKILL.md; `AGENTS.md` never names it.
- Line numbers verified 2026-12-21. The skill files and `docs/tickets/` are uncommitted and were edited today (a Writing standard section was added to the planning skill while this ticket was being filed), so re-open every cited range at plan time.

## Acceptance Criteria

- The old skill is gone: `test ! -e .agents/skills/vgclaw-planning-tickets`.
- `vgclaw-ticket-to-spec` exists: `.agents/skills/vgclaw-ticket-to-spec/SKILL.md` with `name: vgclaw-ticket-to-spec`, shipping `references/spec-template.md` whose opening comment carries the ISO 24495-* plain-language instruction the way `plan-template.md:1-5` does. It documents: the ticket-status and dependencies preconditions; spec output at `docs/specs/VG-NNN-slug.md` with the same number and slug as the ticket; opening every `files` entry at its cited range and citing current behavior, with drift noted; the advisor and UI doc reads for tickets touching those areas; the required end state mirroring the ticket's acceptance criteria; and the stop-and-repair rule for a wrong ticket.
- `vgclaw-spec-to-plan` exists: `.agents/skills/vgclaw-spec-to-plan/SKILL.md` with `name: vgclaw-spec-to-plan`, with the plan template at `references/plan-template.md`. It documents: the spec-exists and spec-freshness preconditions, with drift sending the spec back through vgclaw-ticket-to-spec; plan output at `docs/plans/VG-NNN-slug.md` from the template; the existing-plan rule for `in-progress` tickets (update it, never write a second one); focused verification selection per AGENTS.md with the mandatory `--tsconfig tsconfig.app.json` flag; and a frontmatter description that routes "plan a ticket" through vgclaw-ticket-to-spec first when no spec exists.
- Every grounding rule at `.agents/skills/vgclaw-planning-tickets/SKILL.md:29-35` and the writing standard at `:25-27` survive in exactly one of the two new skills — grep the new skills for the `grooming`-ticket rule, the schema.ts migration rule, the broken-ticket stop rule, the no-status-change rule, the file:line citation rule, and the ISO 24495-* requirement.
- All pointers are updated: `grep -rn 'vgclaw-planning-tickets' .agents AGENTS.md docs/plans docs/specs --exclude=VG-047-replace-planning-skill-with-spec-pipeline.md` returns nothing (the execution plan for this ticket legitimately names the old skill it replaces, so it is excluded; `docs/specs` covers the priority-9+ program spec's pointer, which postdates this ticket's original four); `grep -rln 'vgclaw-planning-tickets' docs/tickets` returns only this ticket; and `vgclaw-executing-plan/SKILL.md` lines 10, 26, and 45 name the correct stage of the new pipeline.
- The program plan changes only where it names the old pipeline: its Plan step (`docs/plans/00-all-tickets.md:60-62`) routes per-ticket work through vgclaw-ticket-to-spec then vgclaw-spec-to-plan. Lanes, phase gates, the just-in-time rule (lines 72-80), and the §5 evaluation checklist stay as written.
