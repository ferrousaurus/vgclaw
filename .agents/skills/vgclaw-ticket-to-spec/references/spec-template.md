<!--
Copy this file to docs/specs/VG-NNN-slug.md (same number and slug as the
ticket), fill in every section, and delete this comment. Write each section
in the ISO 24495-* plain-language format (load iso-24495-3 before writing).
-->
---
kind: spec
ticket: VG-NNN
verified: YYYY-MM-DD
---

# <Imperative title, copied from the ticket>

**Purpose:** one line naming the reader's task and the spec's scope.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** YYYY-MM-DD.

## Current behavior

What the code does today. Every claim cites a path and line range, like
`src/routes/api/chat.ts:31-49`. If the ticket's cited lines have drifted, say
so and cite the current lines.

## Required end state

What is true when the ticket is done. Mirror the ticket's Acceptance
Criteria, and cite the ticket section each item mirrors.

## Constraints

The rules the implementation must respect: invariants from the workflow
skills, scope limits (one ticket, one problem), and anything the plan must
not break.

## Verification

The checks that prove the end state, mirroring the ticket's criteria:
focused suites (`pnpm exec tsx --test --tsconfig tsconfig.app.json <files>` —
the `--tsconfig` flag is mandatory), lint and format for changed files, and
any manual runtime checks with their exact steps.
