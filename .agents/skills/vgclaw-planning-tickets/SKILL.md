---
name: vgclaw-planning-tickets
description: Read a ticket from docs/tickets/ and write a grounded implementation plan into docs/plans/ for VGClaw. Use when asked to plan a ticket, prepare an implementation plan, or get a ticket ready for execution. Covers plan naming, the template at references/plan-template.md, precondition checks, and grounding rules.
---

# VGClaw Ticket Planning

Planning converts a ticket into an executable plan. Plans live in `docs/plans/`, one per ticket, named `VG-NNN-slug.md` with the same number and slug as the ticket. Build each plan from `references/plan-template.md`.

## Preconditions

1. The ticket's status is `defined` (a legacy `open` ticket counts as `defined`; a `grooming` ticket does not). If the ticket is still `grooming`, finish it first using vgclaw-managing-tickets.
2. Every id in the ticket's `dependencies` is `completed` or `accepted`. If one is not, plan that dependency instead, or report the blocker and stop.
3. If the ticket is already `in-progress` or later, a plan already exists. Update the existing plan rather than writing a second one.

## Process

1. Read the ticket end to end: frontmatter, Description, Acceptance Criteria.
2. Open every entry in the ticket's `files` list at its cited line range. The plan must describe the code as it is today. If a citation has drifted, use the current lines and note the drift.
3. Read each `related` ticket for shared context. For each `dependencies` ticket, confirm the work is actually done, not just marked done.
4. Pick verification from AGENTS.md: focused suites with `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` (the `--tsconfig` flag is mandatory), plus `pnpm lint` and `pnpm build` where the change warrants them. Plan only the checks this ticket needs, never the full suite by default.
5. If the ticket touches the advisor tool contract or the Emerald UI, read `docs/ai-advisor-tools.md` or `docs/ui-elements.md` first; those docs define the bounds the plan must respect.
6. Write the plan to `docs/plans/VG-NNN-slug.md` from the template, with frontmatter linking back to the ticket.

## Writing standard

Plans are documentation. Write every plan in the ISO 24495-* plain-language format — load `iso-24495-1`, `iso-24495-3` (technical writing), and `iso-24495-5` (document structure) before writing.

## Grounding rules

- Every statement about current behavior cites a file and line range.
- Steps stay inside the ticket's scope. An improvement you notice along the way becomes a new ticket in `grooming`, not a plan step.
- If the ticket itself is wrong — the bug does not reproduce, a criterion is untestable — stop and fix the ticket via vgclaw-managing-tickets. Never plan around a broken spec.
- Any step that touches `src/lib/db/schema.ts` must say so and call out the migration rule from AGENTS.md: `migration.sql` and `snapshot.json` are generated together and committed together.
- Planning does not change ticket status. Status becomes `in-progress` only when execution begins (vgclaw-executing-plan).
