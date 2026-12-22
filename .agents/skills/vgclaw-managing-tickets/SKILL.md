---
name: vgclaw-managing-tickets
description: Create, update, and triage work tickets in docs/tickets/<status>/ for VGClaw — one subdirectory per lifecycle state (grooming, defined, in-progress, completed, accepted). Use when writing or editing a ticket, choosing frontmatter values, filing a report without duplicates, or moving a ticket through its lifecycle states. Documents the frontmatter schema, the required Description and Acceptance Criteria sections, triage and calibration rubrics, and the acceptance rule: accepted is the developer's manual review, and the AI flips it only on the developer's explicit instruction.
---

# VGClaw Ticket Management

Tickets are the unit of planned work. Each ticket is one Markdown file at `docs/tickets/<status>/NN-slug.md`: the subdirectory is the ticket's current lifecycle state, and `NN` is the zero-padded ticket number (for example, `docs/tickets/accepted/01-chat-rate-limiting-and-spend-caps.md` is VG-001). When creating a ticket, use the next unused number and create the file in `docs/tickets/grooming/`.

## Frontmatter schema

Every ticket opens with this YAML block. Keep the field order stable:

```yaml
---
id: VG-NNN
name: "Imperative one-line title"
description: "One to three sentences: what is wrong and why it matters."
category: security # security | functionality | performance | ui-ux | infrastructure
severity: high # high | medium | low
priority: 10 # 1-10, how much it matters
urgency: 9 # 1-10, how soon it matters
effort: M # S | M | L
status: defined # one of the five lifecycle states below
files: # evidence: real paths with line ranges
  - src/routes/api/chat.ts:31-49
related: [VG-002, VG-004] # other tickets on the same area
dependencies: [] # tickets that must finish first
---
```

Field rules:

- `id`: `VG-NNN`, zero-padded to three digits, matching the filename prefix. Never renumber an existing ticket.
- `files`: every entry must be a real repo path with a line range (`path:start-end`). These entries are evidence, not decoration — update the ranges when the cited code moves.
- `related`: informational cross-references to tickets on the same area.
- `dependencies`: ids that must reach `completed` or `accepted` before this ticket starts. Leave empty when nothing blocks the work.

## Ticket layout

A new ticket must contain at least these sections:

- `## Description` — the full story of the problem: what is wrong, where in the code, and the consequence. The frontmatter `description` is the one-line summary; this section carries the detail.
- `## Acceptance Criteria` — a bulleted list where every item can be verified by a command or by inspection. If you cannot write a testable criterion, the ticket is not ready.

Optional: `## Evidence` — file:line citations, logs, or quoted output backing the description.

Legacy note: tickets VG-001 through VG-045 predate this layout and use `## Problem`, `## Resolution`, and `## Verification` instead. Read the frontmatter `description` plus `## Problem` as their Description, and `## Verification` as their Acceptance Criteria. Do not retitle legacy sections on your own; when you add new sections to a legacy ticket, use the new names.

## Writing standard

Tickets are documentation. Write every ticket — new or edited, including the frontmatter `description` — in the ISO 24495-* plain-language format. Load `iso-24495-1` and `iso-24495-3` before writing or updating one; apply `iso-24495-5` when you add or restructure sections.

## Filing a new ticket

Before writing a new ticket, look for an existing one:

- Search all of `docs/tickets/` — across every status subdirectory, recursively — for the area and the symptom: grep the frontmatter `files` paths and the body text. A report that matches an open ticket becomes a `related` reference on that ticket, not a new file.
- If a new report supersedes or invalidates an old ticket, link both through `related` and tell the developer. Never delete or close a ticket on your own.

Calibrate the frontmatter against the current list, not in isolation:

- `category` — what the user or system experiences: `security` (abuse, exposure, integrity), `functionality` (wrong behavior or a broken contract), `performance` (correct but too slow or heavy), `ui-ux` (works but wrong for people), `infrastructure` (resilience, observability, deployment).
- `severity` — how bad the consequence is today: `high` (abuse, data loss, or a broken main flow), `medium` (degraded or misleading behavior), `low` (cosmetic or latent).
- `priority` (1–10) — how much it matters relative to the other open tickets: 9–10 before most other work, 4–6 real but patient, 1–3 whenever.
- `urgency` (1–10) — how soon it bites: 8–10 active harm or blocking other work now, 4–7 soon, 1–3 later.
- `effort` — `S` one file or one focused change, `M` a few files or one subsystem, `L` cross-cutting, schema changes, or new infrastructure.

## Lifecycle

`status` moves through five states, in this order:

1. `grooming` — a raw idea. The acceptance criteria are incomplete or untestable. Not ready to plan.
2. `defined` — the frontmatter is complete, the Description is accurate, and every acceptance criterion is testable. Ready to plan.
3. `in-progress` — a plan in `docs/plans/` is being executed for this ticket.
4. `completed` — the implementation is done and every verification step in the ticket's plan passed.
5. `accepted` — the developer has manually reviewed the completed work. This is the end of the line.

The same five states name the subdirectories of `docs/tickets/`: `grooming/`, `defined/`, `in-progress/`, `completed/`, and `accepted/`. A ticket file always sits in the subdirectory matching its frontmatter `status`. Every status change is also a move: update the frontmatter `status` and `git mv` the file into the matching subdirectory in the same change — create the subdirectory first when no ticket has reached that state yet — so the status field and the path never disagree.

Historical note: tickets written before this lifecycle used `status: open`; read `open` as `defined`. Tickets written before the subdirectory sort sat directly in `docs/tickets/`.

### What you may and may not do with status

You may:

- Create a new ticket with status `grooming`.
- Move `grooming` to `defined` once the description and acceptance criteria are complete and testable.
- Set `in-progress` when execution of the ticket's plan begins.
- Set `completed` when the plan's verification commands have all passed.

You must not:

- Decide acceptance. `accepted` is the developer's manual review: never move a ticket from `completed` to `accepted` on your own judgment. The one permitted path is mechanical — after the developer states they have reviewed a lane and explicitly approves it, you may perform the flip, and the merge and cleanup that go with it, recording that you acted on their instruction (vgclaw-reviewing-lanes has the procedure). An executing lane never accepts its own work.
- Change or revert the status of an `accepted` ticket, or any status, without an explicit request.
- Invent status values beyond these five.

## Keeping tickets honest

- When cited code changes, update the `files` ranges and any section text that has gone stale.
- One ticket, one problem. Something you discover along the way that is out of scope becomes a new ticket in `grooming`, never a quiet addition to an existing one.
