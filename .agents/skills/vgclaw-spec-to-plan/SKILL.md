---
name: vgclaw-spec-to-plan
description: "Turn a current, developer-approved VGClaw spec at docs/specs/VG-NNN-slug.md into an executable plan at docs/plans/VG-NNN-slug.md. When asked to plan a ticket and no spec exists, route through vgclaw-ticket-to-spec first."
---

# VGClaw Spec-to-Plan

This skill converts one approved spec into one executable plan. It never
investigates from scratch: the spec carries the grounding, and this skill
confirms it is still true.

## Preconditions

1. A spec exists at `docs/specs/VG-NNN-slug.md` and the developer has
   approved it.
2. The spec is current: re-open each cited `path:line-range` and confirm the
   Current behavior section still matches. If the code has drifted, stop and
   send the spec back through vgclaw-ticket-to-spec.
3. If the ticket is already `in-progress`, a plan already exists at
   `docs/plans/VG-NNN-slug.md` — update that plan; never write a second one.

## Process

1. Read the spec end to end, then re-open its citations (precondition 2).
2. Pick verification from AGENTS.md: focused suites with
   `pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` — the
   `--tsconfig` flag is mandatory; never the full suite by default. Plan
   only the checks the ticket needs.
3. Write `docs/plans/VG-NNN-slug.md` from `references/plan-template.md`,
   with the same number and slug as the ticket: ordered implementation
   steps, the exact verification commands, and rollback.

## Grounding rules

- A step touching `src/lib/db/schema.ts` must say so and call out the
  migration rule from AGENTS.md: `migration.sql` and `snapshot.json` are
  generated together and committed together.
- Planning changes no ticket status. `in-progress` is set only when
  execution begins (vgclaw-executing-plan).

## Writing standard

Plans are documentation. Write every plan in the ISO 24495-* plain-language
format — load `iso-24495-1`, `iso-24495-3` (technical writing), and
`iso-24495-5` (document structure) before writing.
