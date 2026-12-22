---
id: VG-060
name: "Fix the stale eslint-disable comment in http-cache.ts"
description: "http-cache.ts carries an eslint-disable-next-line comment, but the repo lints with oxlint. The suppression targets a linter that does not run, so the comment is dead or the rule it silenced is unsilenced."
category: infrastructure
severity: low
priority: 1
urgency: 1
effort: S
status: grooming
files:
  - src/lib/http-cache.ts:77
related: [VG-052]
dependencies: []
---

## Description

`src/lib/http-cache.ts:77` carries
`// eslint-disable-next-line promise/avoid-new -- setTimeout rejects this
timeout promise from a callback.` The repo lints with oxlint (`pnpm lint`,
per repo AGENTS.md). An eslint-disable comment has no effect there, so
either the comment is dead weight, or oxlint flags the line and nothing
silences it.

## Acceptance Criteria

- The comment is deleted, or replaced with the oxlint suppression form, and
  the stated reason survives.
- `pnpm exec oxlint src/lib/http-cache.ts` passes.
