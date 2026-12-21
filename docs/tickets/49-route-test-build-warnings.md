---
id: VG-049
name: "Stop TanStack Start from warning about test files under src/routes"
description: "src/routes/api/health.test.ts and src/routes/api/status.test.ts export no Route, so the TanStack Start build warns on every build. The warnings are noise and can mask real route problems."
category: infrastructure
severity: low
priority: 2
urgency: 2
effort: S
status: grooming
files:
  - src/routes/api/health.test.ts:1
  - src/routes/api/status.test.ts:1
related: []
dependencies: []
---

## Description

During VG-002's build verification on 2026-12-21, the TanStack Start build
emitted warnings because `src/routes/api/health.test.ts` and
`src/routes/api/status.test.ts` live under `src/routes/` but export no
`Route` — the file-based router scans them and complains. The warnings are
pre-existing (not caused by any lane) and appear on every build, so they
train everyone to ignore build output, which is exactly how real route
problems get missed.

The fix is undecided: move the test files out of `src/routes/`, exclude
`*.test.ts` from the route scan, or another approach the codebase supports.

## Acceptance Criteria

Draft criteria — the ticket stays `grooming` until the approach is chosen:

- `pnpm build` completes with no warning about test files.
- Both suites still run under `pnpm exec tsx --test --tsconfig tsconfig.app.json`.
