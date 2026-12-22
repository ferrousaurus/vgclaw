---
id: VG-061
name: "Point AGENTS.md at the file that actually builds the theme"
description: "AGENTS.md says theme and font are set in src/components/utils/Providers.tsx. The Mantine theme is built in ThemeProvider.tsx; Providers.tsx only composes the provider tree, so sessions following the pointer land in the wrong file."
category: infrastructure
severity: low
priority: 2
urgency: 2
effort: S
status: grooming
files:
  - AGENTS.md:26
  - src/components/utils/ThemeProvider.tsx:46-58
related: [VG-035, VG-022, VG-032]
dependencies: []
---

## Description

`AGENTS.md:26` tells sessions that "theme/font are set in
`src/components/utils/Providers.tsx`". They are not. The Mantine theme is
built by `buildMantineTheme` with `createTheme`
(`src/components/utils/ThemeProvider.tsx:46-58`), and Providers.tsx only
wraps the provider tree. A session following AGENTS.md edits the wrong file
for theme work.

## Acceptance Criteria

- AGENTS.md names `ThemeProvider.tsx` as the place theme and font are set,
  verified against current code.
- No other AGENTS.md claim about where the theme is built disagrees with
  the code.
