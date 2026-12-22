---
name: vgclaw-ticket-to-spec
description: "Ground a defined VGClaw ticket into a reviewable spec at docs/specs/VG-NNN-slug.md - cited current behavior, the required end state, and constraints - for the developer to review before any plan is written. Use when a ticket needs planning and docs/specs/ holds no current spec for it, or when an existing spec has gone stale against the code."
---

# VGClaw Ticket-to-Spec

Spec'ing converts one ticket into one grounded spec. The developer reviews
the spec; vgclaw-spec-to-plan then turns the approved spec into the plan.

## Preconditions

1. The ticket's status is `defined` (the file sits at
   `docs/tickets/defined/NN-slug.md`; a legacy `open` ticket counts as
   `defined`; a `grooming` ticket does not). If the ticket is still
   `grooming`, finish it first using vgclaw-managing-tickets.
2. Every id in the ticket's `dependencies` is `completed` or `accepted` —
   actually done, not just marked done. If one is not, spec that dependency
   instead, or report the blocker and stop.
3. If `docs/specs/VG-NNN-slug.md` already exists, re-ground it in place
   against current code; never write a second spec file for one ticket.

## Process

1. Read the ticket end to end: frontmatter, Description, Acceptance
   Criteria.
2. Open every entry in the ticket's `files` list at its cited line range.
   Record current behavior with citations; where a citation has drifted, use
   the current lines and note the drift.
3. Read each `related` ticket for shared context. For each `dependencies`
   ticket, confirm the work is actually done.
4. Read `docs/ai-advisor-tools.md` first when the ticket touches the advisor
   tool contract; read `docs/ui-elements.md` first when it touches the
   Emerald UI. Those docs define the bounds the spec must respect.
5. Write `docs/specs/VG-NNN-slug.md` from `references/spec-template.md`,
   with the same number and slug as the ticket. State the required end
   state, mirroring the ticket's acceptance criteria, and the constraints
   the implementation must respect. Settle the ticket's open decisions
   where the code grounds an answer; leave the rest to the developer's spec
   review.
6. Hand the spec to the developer for review. The plan waits for their
   approval.

## Grounding rules

- Every statement about current behavior cites a file and line range.
- An improvement you notice along the way becomes a new ticket in
  `grooming`, never a quiet addition to the spec.
- A wrong ticket — the bug does not reproduce, a criterion is untestable —
  stops here for repair via vgclaw-managing-tickets.
  Never spec around a broken ticket.
- Spec'ing changes no ticket status. `in-progress` is set only when
  execution begins (vgclaw-executing-plan).

## Writing standard

Specs are documentation. Write every spec in the ISO 24495-* plain-language
format — load `iso-24495-1`, `iso-24495-3` (technical writing), and
`iso-24495-5` (document structure) before writing.
