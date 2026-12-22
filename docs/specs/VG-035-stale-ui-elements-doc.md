---
kind: spec
ticket: VG-035
verified: 2026-12-21
---

# Fix the stale repository-state paragraph in docs/ui-elements.md

**Purpose:** this spec grounds ticket VG-035 so you can review which claims in
`docs/ui-elements.md` are stale and what the corrected paragraph must say. It
changes one documentation file only; no code changes.
**Reader:** the developer reviewing this spec, and the session that plans and
executes the ticket. **Verified:** 2026-12-21.

## Current behavior

**The stale paragraph.** `docs/ui-elements.md:171` is the repository-state
paragraph. It makes four claims, all stale:

1. "the home page currently renders only `<Panel />`
   (`src/pages/index.tsx:1–7`)" — wrong. `src/pages/index.tsx` is a two-line
   re-export of `HomePage` and `HomePageProps` from
   `#vgclaw/routes/index.tsx` (`src/pages/index.tsx:1-2`). It renders nothing.
2. "The existing `Panel` is a Mantine `Box`
   (`src/components/common/Panel.tsx:1–9`)" — wrong. The file does not exist.
   `src/components/common/` contains only `HomePage.module.css` (glob of
   `src/components/common/*`, verified 2026-12-21).
3. "with a CSS margin, padding, and inset bevel
   (`src/components/common/Panel.module.css:1–9`)" — wrong. That file does not
   exist either.
4. The implicit claim that a gallery or demo shell would host in a generic
   box — moot once `Panel` is gone.

This is broader than the `Panel.tsx` reference the repo AGENTS.md already
flags: the paragraph's path, component, and rendered page are all wrong.

**What the home page actually is.** `HomePage` lives in
`src/routes/index.tsx:7-39` and is registered as the `/` route
(`src/routes/index.tsx:41-43`). It already renders an Emerald-style
composition: a centered stage and frame (`src/routes/index.tsx:9-10`), a title
banner with the VGCLAW wordmark and version lockup
(`src/routes/index.tsx:11-14`), a main-menu nav with one `TEAMS` row and
cursor (`src/routes/index.tsx:16-28`), and a message strip with a continue
arrow (`src/routes/index.tsx:30-35`). Styles come from
`src/components/common/HomePage.module.css` and
`src/styles/UiCommon.module.css` (`src/routes/index.tsx:1-2`).

**What the doc gets right elsewhere.** The rest of `docs/ui-elements.md`
(lines 1-169, 173-179) is self-contained Emerald reference material — geometry,
palettes, decompilation citations, and fixture tables — with no other claims
about repository files. The closing acceptance list (lines 173-179) is
unaffected.

**Where theme and font actually come from.** The repo AGENTS.md notes the
doc's Panel reference is obsolete and that theme/font are set in
`src/components/utils/Providers.tsx`. Verified: `Providers.tsx:22` wraps the
tree in `ThemeProvider`, and `ThemeProvider.tsx:293` applies
`MantineProvider` with a `createTheme` built at `ThemeProvider.tsx:48` — so
any rewritten paragraph must not imply that Panel (or any single component)
owns the theme.

## Required end state

Each item mirrors the ticket's Resolution and Verification sections.

1. **No stale claims survive.** The paragraph at `docs/ui-elements.md:171` no
   longer names `Panel`, `Panel.tsx`, `Panel.module.css`, or a `<Panel />`
   render (ticket Resolution).
2. **The home page is described accurately or not at all.** Either delete the
   paragraph — the Emerald reference material stands alone (ticket
   Resolution) — or rewrite it to describe the actual home page: the
   Emerald-style title/menu/message composition in
   `src/routes/index.tsx:7-39`, with its styles in
   `src/components/common/HomePage.module.css` and
   `src/styles/UiCommon.module.css`.
3. **Every path and component in the rewritten paragraph exists.** A reviewer
   can check each cited path against the tree and find it (ticket
   Verification).

## Constraints

- **Scope limit.** Touch only `docs/ui-elements.md:171` and, if kept, its
  replacement wording. Do not restructure the surrounding sections
  (lines 1-169, 173-179) or renumber the still references.
- **Keep the doc's purpose intact.** The paragraph's role is to connect the
  Emerald reference material to this repository. If the rewrite cannot ground
  that connection in real files, deleting the paragraph is the correct
  resolution (ticket Resolution).
- **Respect the AGENTS.md note.** Do not reintroduce a Panel-style claim; the
  repo convention is that theme and font come from `Providers.tsx:22` and
  `ThemeProvider.tsx:48,293`, not a standalone component.
- **No invented capabilities.** The rewrite must not claim the home page hosts
  fixtures or a gallery yet; `src/routes/index.tsx:7-39` renders a landing
  page with one nav row, nothing more.

## Verification

- **Path audit.** Re-check every path and component named in the rewritten
  (or deleted) paragraph against the tree, exactly as the ticket's
  Verification section requires: `src/pages/index.tsx:1-2`,
  `src/routes/index.tsx:1-43`, `src/components/common/`,
  `src/styles/UiCommon.module.css`.
- **Grep guard.** `grep -n "Panel" docs/ui-elements.md` returns nothing, and
  `grep -n "src/pages" docs/ui-elements.md` returns nothing unless the rewrite
  cites that re-export file deliberately and correctly.
- **Lint and format.** `pnpm exec oxlint` does not lint Markdown; run
  `pnpm exec oxfmt docs/ui-elements.md` if the formatter covers it — check
  `oxfmt.config.ts` ignore patterns first.
- **No runtime checks.** Documentation-only change; no test suite applies.
