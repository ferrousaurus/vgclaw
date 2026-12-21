<!--
Copy this file to docs/plans/VG-NNN-slug.md (same number and slug as the
ticket), fill in every section, and delete this comment. Write each section
in the ISO 24495-* plain-language format (load iso-24495-3 before writing).
-->
---
ticket: VG-NNN
title: "Imperative one-line title, copied from the ticket"
---

## Goal

One or two sentences: what is true when this plan is done. Mirror the ticket's Acceptance Criteria, not the ticket's whole story.

## Current behavior

What the code does today. Every claim cites a path and line range, like `src/routes/api/chat.ts:31-49`. If the ticket's cited lines have drifted, say so and cite the current lines.

## Implementation steps

Ordered and numbered. Each step names the files it touches, says what to change, and why. If a step touches `src/lib/db/schema.ts`, note that the drizzle migration (`migration.sql` and `snapshot.json`) must be generated and committed together.

1. ...

## Verification

The exact commands that prove the plan is done, with nothing extra:

- `pnpm exec tsx --test --tsconfig tsconfig.app.json <focused test files>` — the `--tsconfig` flag is mandatory; without it JSX suites fail with "React is not defined".
- `pnpm lint` — when source files changed.
- `pnpm build` — when the change affects types or the build graph.

## Rollback and risks

What could go wrong, what to revert if it does, and follow-up work worth filing as new tickets (never folded into this plan).
