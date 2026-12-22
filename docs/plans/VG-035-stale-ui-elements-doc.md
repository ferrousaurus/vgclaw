---
ticket: VG-035
title: "Fix the stale repository-state paragraph in docs/ui-elements.md"
---

## Goal

The repository-state paragraph at `docs/ui-elements.md:171` no longer names
`Panel`, `Panel.tsx`, `Panel.module.css`, or a `<Panel />` render; it
describes the real home page with paths a reviewer can find in the tree, and
no other part of the document changes.

## Current behavior

`docs/ui-elements.md:171` is the repository-state paragraph. All four of its
claims are stale (verified 2026-12-21):

1. "the home page currently renders only `<Panel />`
   (`src/pages/index.tsx:1–7`)" — wrong. `src/pages/index.tsx:1-2` is a
   two-line re-export of `HomePage` and `HomePageProps` from
   `#vgclaw/routes/index.tsx`; it renders nothing.
2. "The existing `Panel` is a Mantine `Box`
   (`src/components/common/Panel.tsx:1–9`)" — wrong. The file does not
   exist; `src/components/common/` contains only `HomePage.module.css`.
3. "with a CSS margin, padding, and inset bevel
   (`src/components/common/Panel.module.css:1–9`)" — wrong. That file does
   not exist either.
4. The implicit claim that a generic box would host a gallery or demo shell —
   moot once `Panel` is gone.

A grep confirms `Panel` and `src/pages` appear nowhere else in the document;
the rest (lines 1-169, 173-179) is self-contained Emerald reference material
and an acceptance list, all unaffected.

What the home page actually is: `HomePage` lives at
`src/routes/index.tsx:7-39` and is registered as the `/` route
(`src/routes/index.tsx:41-43`). It renders an Emerald-style composition — a
centered stage and frame (`:9-10`), a title banner with the VGCLAW wordmark
and version lockup (`:11-14`), a main-menu nav with one `TEAMS` row and
cursor (`:16-28`), and a message strip with a continue arrow (`:30-35`).
Styles come from `src/components/common/HomePage.module.css` and
`src/styles/UiCommon.module.css` (`src/routes/index.tsx:1-2`).

Theme and font come from `src/components/utils/Providers.tsx:22` (wraps
`ThemeProvider`), whose `createTheme` is built at
`src/components/utils/ThemeProvider.tsx:48` and applied via
`MantineProvider` at `ThemeProvider.tsx:293` — the repo convention the
rewritten paragraph must respect.

## Implementation steps

1. **Rewrite the paragraph in place.** Replace the full paragraph at
   `docs/ui-elements.md:171` with:

   > In this repository, the home page (`/`) is the Emerald-style composition
   > in `src/routes/index.tsx:7–39`: a centered stage and frame, a title
   > banner with the VGCLAW wordmark and version lockup, a main-menu list
   > with one TEAMS row and cursor, and a message strip with a continue
   > arrow. Its styles come from `src/components/common/HomePage.module.css`
   > and the shared frame primitives in `src/styles/UiCommon.module.css`
   > (`src/routes/index.tsx:1–2`). Theme and font are set in
   > `src/components/utils/Providers.tsx` (which wraps `ThemeProvider` at
   > `Providers.tsx:22`; the theme is built at `ThemeProvider.tsx:48` and
   > applied via `MantineProvider` at `ThemeProvider.tsx:293`), not by any
   > single component. The page hosts no fixture gallery or demo shell yet.

   Why rewrite rather than delete: the paragraph's role is to connect the
   Emerald reference material to this repository, and the repository does
   have a real Emerald-style composition, so the connection stays grounded in
   files a reviewer can check. Every claim above is verified against
   `src/routes/index.tsx:1-43`, the `src/components/common/` directory
   contents, and `Providers.tsx:22` / `ThemeProvider.tsx:48,293`. The final
   sentence states explicitly that no fixtures or gallery exist yet, per the
   no-invented-capabilities constraint, and the theme sentence avoids
   implying any single component (such as the old `Panel`) owns the theme.
   Keep the document's citation style (en dashes in line ranges).

2. **Touch nothing else.** Lines 1-169 and 173-179 stay as they are, and the
   still references are not renumbered. Why: the spec's scope limit — the
   rest of the document is correct self-contained reference material.

## Verification

- Path audit. Re-check every path and component the rewritten paragraph
  cites against the tree, exactly as the ticket's Verification section
  requires: `src/pages/index.tsx:1-2` (cited correctly this time or not at
  all — the rewrite does not cite it), `src/routes/index.tsx:1-43`,
  `src/components/common/`, `src/styles/UiCommon.module.css`,
  `src/components/utils/Providers.tsx`,
  `src/components/utils/ThemeProvider.tsx:48,293`.
- Grep guards. `grep -n "Panel" docs/ui-elements.md` returns nothing, and
  `grep -n "src/pages" docs/ui-elements.md` returns nothing.
- Format: `pnpm exec oxfmt docs/ui-elements.md` — `oxfmt.config.ts:4` has
  `ignorePatterns: []`, so the formatter covers Markdown. Skip `pnpm lint`:
  `oxlint` does not lint Markdown.
- No runtime checks. Documentation-only change; no test suite applies.

## Rollback and risks

- **Revert path.** A single-file revert restores the stale paragraph; there
  is no code or build impact.
- **Risks.** Minimal. The only failure mode is reintroducing a stale path or
  a Panel-style claim — the grep guards are the check — or implying the home
  page hosts fixtures it does not, which the final sentence forecloses.
- **Follow-up tickets to file (not folded in):** none. The related AGENTS.md
  note about the theme/font location is already tracked by ticket VG-061
  (`61-agents-md-theme-provider-location.md`).

## Completion log

**Date:** 2026-12-21.

**What changed.** The stale repository-state paragraph at `docs/ui-elements.md:171`
now describes the real home page. It points to `src/routes/index.tsx:7–39` and its
two stylesheets. It says that theme and font come from `Providers.tsx:22`,
`ThemeProvider.tsx:48`, and `ThemeProvider.tsx:293`, not from one component. It
states that the page has no fixture gallery or demo shell yet. No other line of
`docs/ui-elements.md` changed. The ticket status went from `defined` to
`in-progress` and then to `completed`.

**Deviations.** None from the plan body. The worktree was created with
`git worktree add` under `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-035-stale-ui-elements-doc`
on branch `VG-035-stale-ui-elements-doc`. This follows the orchestrator's
instruction after `opencode.worktree_create` was found to bind to the wrong
repository. The plan and spec files were copied into the worktree and committed
with the work.

**Path audit (exit 0).** Every path and line range in the new paragraph exists
and matches:

- `src/routes/index.tsx:1-43`: lines 1-2 import the two stylesheets. Lines 7-39
  define `HomePage`. Lines 41-43 register it as the `/` route.
- `src/components/common/`: contains only `HomePage.module.css`.
- `src/styles/UiCommon.module.css`: exists.
- `src/components/utils/Providers.tsx:22`: wraps children in `ThemeProvider`.
- `src/components/utils/ThemeProvider.tsx:48`: calls `createTheme`.
- `src/components/utils/ThemeProvider.tsx:293`: renders `MantineProvider`.

**Grep guards.**

- `grep -n "Panel" docs/ui-elements.md` found nothing (exit 1).
- `grep -n "src/pages" docs/ui-elements.md` found nothing (exit 1).

**Format.** `pnpm exec oxfmt docs/ui-elements.md` finished on 1 file (exit 0).
`pnpm lint` was skipped because `oxlint` does not lint Markdown. No runtime
checks were run because this is a documentation-only change.
