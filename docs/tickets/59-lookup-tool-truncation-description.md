---
id: VG-059
name: "Tell the model when lookup search results are truncated"
description: "The lookup tool's output schema declares a truncated flag and the search sets it, but the tool description never mentions it. The model has no documented signal that a search list was cut off."
category: functionality
severity: low
priority: 2
urgency: 1
effort: S
status: grooming
files:
  - src/lib/teams/advisor-tools/lookup-search.ts:265
  - src/lib/teams/advisor-tools/advisor-tool-definitions.ts:85
  - src/lib/teams/advisor-tools/advisor-tool-definitions.ts:91-95
related: [VG-013]
dependencies: []
---

## Description

`lookup_battle_data` search results stop at 20 matches. The code sets
`truncated: totalMatched > results.length`
(`src/lib/teams/advisor-tools/lookup-search.ts:265`), and the output schema
declares the flag
(`src/lib/teams/advisor-tools/advisor-tool-definitions.ts:85`). The tool
description text
(`src/lib/teams/advisor-tools/advisor-tool-definitions.ts:91-95`) says
"bounded search (max 20 results)" but never names the `truncated` flag, so
the model can read a cut-off list as complete.

## Acceptance Criteria

- The tool description names the `truncated` flag and says what it means.
- `docs/ai-advisor-tools.md` matches the description, per the advisor tool
  contract in the vgclaw-advisor-changes skill.
- The advisor tool tests pass:
  `pnpm exec tsx --test --tsconfig tsconfig.app.json <advisor test files>`.
