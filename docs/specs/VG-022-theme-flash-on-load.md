---
kind: spec
ticket: VG-022
verified: 2026-12-21
---

# Eliminate the flash of wrong theme on load

**Purpose:** state what must be true so a signed-in user's first paint already shows their saved
theme. **Reader:** the developer reviewing this spec, and the session that plans and executes the
ticket. **Verified:** 2026-12-21.

## Current behavior

- **Theme applied after hydration.** `document.documentElement.dataset.theme` is set in a
  post-hydration effect keyed on `activeTheme`
  (`src/components/utils/ThemeProvider.tsx:221-226`). The ticket cited lines 119-135; the code has
  moved, so the current lines are 221-226.
- **Persisted theme arrives late.** `persistedTheme` falls back to `DEFAULT_THEME_ID` unless the
  preference query succeeded (`src/components/utils/ThemeProvider.tsx:213-216`). The query runs
  after sign-in resolves, with `staleTime: 5 * 60 * 1000`, `refetchOnWindowFocus: false`, and
  `refetchOnReconnect: false` (`src/components/utils/ThemeProvider.tsx:192-207`).
- **Server read exists but nothing reads it during SSR.** `getThemePreference` is a GET server
  function that resolves the session and reads `user.theme` from Postgres
  (`src/lib/theme/server.ts:32-34`; service at `src/lib/theme/preference.ts:47-56`). No root loader
  or server render calls it, and the SSR HTML carries no `data-theme`
  (`src/components/utils/Root.tsx:203` renders `<html lang="en" {...mantineHtmlProps}>` without
  one).
- **Emerald is the default everywhere.** `DEFAULT_THEME_ID` is `"emerald"`
  (`src/lib/themes.ts:7`). The CSS keys Emerald off bare `:root`
  (`src/styles/themes.css:1-2`), so absent `data-theme` the first paint is Emerald. Red-blue
  applies only through `:root[data-theme="red-blue"]`
  (`src/styles/themes.css:196-197,369-371`).
- **Mantine theme is rebuilt from the active theme.** `buildMantineTheme` maps the active theme to
  fonts and colors (`src/components/utils/ThemeProvider.tsx:46-58`, memoized at 262). A late
  theme change therefore also swaps the font.
- **In-session changes already work.** `selectTheme` applies an optimistic theme and saves it
  (`src/components/utils/ThemeProvider.tsx:239-260` with `saveThemeSelection` at 74-128); the
  effect at 221-226 applies the result. Only the initial load path is broken.

## Required end state

- **SSR carries the theme.** The persisted theme is available server-side (ticket Resolution:
  persist it in a cookie), and the SSR HTML sets `data-theme` on `<html>` before the first paint.
  This mirrors the ticket Resolution's first sentence and its Verification bullet (first paint is
  already red-blue).
- **Client render matches from the first frame.** `createTheme` receives the same persisted theme
  so fonts and colors are correct at the first client render (ticket Resolution's second
  sentence). This mirrors the Verification bullet's "no swap visible" and the problem statement's
  "font swap".
- **No flash on hard reload.** With a red-blue account, a hard reload paints red-blue first,
  with no Emerald phase and no visible re-theme (ticket Verification bullet).
- **In-session switching keeps working.** Selecting a theme in the modal still applies it
  immediately and persists it (existing behavior cited at `ThemeProvider.tsx:239-260`); this
  mirrors the ticket's unchanged behavior, not a new criterion.

## Constraints

- **The attribute lands on `<html>`.** The CSS selectors require it on the root element
  (`src/styles/themes.css:1-2,196-197`), and the current effect writes to
  `document.documentElement` (`ThemeProvider.tsx:221-226`).
- **Validate the cookie value.** Parse it with `parseThemeId`
  (`src/lib/themes.ts:59-61`) and keep writes guarded by `themePreferenceInputSchema`
  (`src/lib/theme/preference.ts:24-28`). The cookie holds a theme id, never a secret; do not read
  secret values from `.env*` files (repo AGENTS.md).
- **Reuse the existing server read machinery.** The ticket Resolution names the server-side
  `getThemePreference` machinery (`src/lib/theme/server.ts:32-34`,
  `src/lib/theme/preference.ts:41-56`) as the read path; ground the cookie write in the same
  service rather than a parallel implementation.
- **Do not break the in-session path.** `saveThemeSelection`'s query cancel/write sequence
  (`ThemeProvider.tsx:96-127`) and VG-032's disabled logic (it gates on `isPreferenceReady` and
  `isSaving`, `src/components/utils/ThemeModal.tsx:104`) must keep working.
- **Related ticket context, no dependency.** VG-026 (unrelated: Back during streaming) shares the
  symptom that a failed preference load leaves the user on Emerald; the ticket Problem states this
  combination. VG-022 removes the dependency of first paint on that query's success.
- **Scope limit.** One ticket, one problem: the first-paint flash. No other theme-model changes.

## Verification

- **Focused suites.** Run the existing theme suites plus any new cookie/SSR test file the plan
  adds, in the required form (the `--tsconfig` flag is mandatory):
  `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/theme/preference.test.ts src/lib/themes.test.ts`
  (existing suites: `src/lib/theme/preference.test.ts`, `src/lib/themes.test.ts`).
- **Lint and format.** `pnpm exec oxlint <changed files>` and
  `pnpm exec oxfmt <changed files>` — only on the files the change touches.
- **Manual runtime check** (mirrors the ticket Verification bullet): sign in with a red-blue
  account, hard-reload, and confirm the first paint is already red-blue. Use a paint screenshot or
  disable CSS transitions to make the check decisive.
