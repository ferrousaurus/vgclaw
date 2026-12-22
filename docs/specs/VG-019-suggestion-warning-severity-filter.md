---
kind: spec
ticket: VG-019
verified: 2026-12-21
---

# Filter suggestion warnings to the severities the option introduced

**Purpose:** review and plan the change that stops suggestion options from presenting
pre-existing error-severity slot issues as if they were new warnings.
**Reader:** the developer reviewing this spec, and the session that plans and executes
the ticket. **Verified:** 2026-12-21.

## Current behavior

- **Warnings come from the whole slot:** `suggest` builds each option's `warnings` by
  mapping over `slotInspection?.issues` — every issue on the resulting slot, whatever
  its severity — deduplicated by message only (the first 400 characters), capped at 16
  entries
  ([suggest.ts:142-145](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L142-L145)).
- **Citation drift:** the ticket cites `suggest.ts:148`; the `Set` construction now
  sits at lines 143-145.
- **Baseline errors survive on purpose:** the tool rejects an option only for newly
  introduced error-severity issues; it compares the after-state against the
  before-state's error keys
  ([suggest.ts:98-102](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L98-L102),
  [119-141](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L119-L141)).
  A pre-existing error the option did not cause therefore passes rejection and then
  lands in the option's `warnings`.
- **Severity vocabulary:** issues carry `severity` of `error | unknown | incomplete |
  warning`
  ([roster-inspection.ts:24](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/roster-inspection.ts#L24)).
- **The mislabel in the UI:** the browser prefixes every warning with a literal
  "Warning: " when rendering the option
  ([SuggestionButtons.tsx:128-136](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L128-L136)).
  A pre-existing error such as "Move X is not in Y's reference learnset." thus shows as
  "Warning: …" on a button that would, in fact, keep that condition.
- **Contract context:** the errors/warnings distinction is maintained elsewhere in the
  contract — `check_team_legality` reports separate `errors` and `warnings` summary
  counts
  ([advisor-tool-definitions.ts:163-168](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/advisor-tool-definitions.ts#L163-L168)),
  and the `suggest` tool description promises `warnings`
  ([ai-advisor-tools.md:26](file:///Users/jordanrust/source/ferrousaurus/vgclaw/docs/ai-advisor-tools.md#L26)).

## Required end state

- **No false new warnings:** a suggestion option's warnings must not present a
  pre-existing error-severity issue as a new warning (mirrors the ticket's Problem and
  Verification sections).
- **Severity filter or distinct label:** the ticket's Resolution offers two routes —
  filter the list to `issue.severity === "warning" || issue.severity === "incomplete"`,
  or keep pre-existing errors but label them distinctly (for example "Already present:
  …"). The ticket leaves the choice open; settle it at spec review. Either route
  satisfies the verification criterion below.
- **Unit test:** with a slot carrying a pre-existing error-severity issue plus a fix
  option, the option's warnings do not present that error as a new warning (mirrors the
  ticket's Verification section).

## Constraints

- **Scope is the warning list only:** change the construction at
  [suggest.ts:142-145](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L142-L145).
  Rejection logic
  ([suggest.ts:119-141](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L119-L141)),
  effects, changes, and the version-2 schema keep their shapes; `warnings` stays a
  string array
  ([ai-advisor-tools.md:30](file:///Users/jordanrust/source/ferrousaurus/vgclaw/docs/ai-advisor-tools.md#L30)).
- **The "unknown" severity is an open question:** unknown-severity issues (unresolved
  references) also render as "Warning:" today, and the ticket's proposed filter would
  silence them too. The ticket does not cover them — decide at spec review whether
  unknowns stay visible, are filtered, or get their own label.
- **Bounds survive:** whichever route wins, keep the dedupe, the 400-character slice,
  and the 16-entry cap from the current construction
  ([suggest.ts:143-145](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/lib/teams/advisor-tools/suggest.ts#L143-L145)).
- **One ticket, one problem:** do not touch how `inspectRoster` classifies issues or how
  `check_team_legality` reports severities.
- **If the label route wins,** the "Warning: " prefix in the UI
  ([SuggestionButtons.tsx:130-134](file:///Users/jordanrust/source/ferrousaurus/vgclaw/src/components/chat/SuggestionButtons.tsx#L130-L134))
  must still make sense for whatever strings reach it; coordinate the wording change in
  the same plan.

## Verification

- **Focused suites:**
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/teams/advisor-tools/suggest.test.ts src/lib/teams/advisor-tools/suggest-options.test.ts`
  — add the ticket's criterion as a new case: a pre-existing error-severity issue on the
  slot plus a fix option, asserting the option's warnings exclude it.
- **Lint and format:** run `pnpm exec oxlint` and `pnpm exec oxfmt` on the changed
  files only.
- **Full suite:** `pnpm test` before claiming done.
- **Manual runtime check:** open an advisor chat for a team slot that already carries a
  learnset error, request a suggestion for that slot, and confirm the rendered button
  shows no "Warning: …" line for the pre-existing error.
