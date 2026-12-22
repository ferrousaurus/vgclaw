---
ticket: VG-022
title: "Eliminate the flash of wrong theme on load"
---

## Goal

A signed-in user's first paint already shows their saved theme. The server
render sets `data-theme` on `<html>` from a persisted cookie, the first client
render builds fonts and colors from the same theme, a hard reload on a red-blue
account paints red-blue with no Emerald phase, and in-session theme switching
keeps working exactly as it does today.

## Current behavior

Verified 2026-12-21 against `docs/specs/VG-022-theme-flash-on-load.md`; every
cited line matches the code today.

- **Theme applied after hydration.** `document.documentElement.dataset.theme`
  is set in a post-hydration effect keyed on `activeTheme`
  (`src/components/utils/ThemeProvider.tsx:221-226`).
- **Persisted theme arrives late.** `persistedTheme` falls back to
  `DEFAULT_THEME_ID` unless the preference query succeeded
  (`src/components/utils/ThemeProvider.tsx:213-216`). The query runs after
  sign-in resolves, with `staleTime: 5 * 60 * 1000`,
  `refetchOnWindowFocus: false`, and `refetchOnReconnect: false`
  (`src/components/utils/ThemeProvider.tsx:192-207`).
- **Server read exists but nothing uses it during SSR.** `getThemePreference`
  is a GET server function that resolves the session and reads `user.theme`
  (`src/lib/theme/server.ts:32-34`; service at
  `src/lib/theme/preference.ts:47-56`). No root loader or server render calls
  it, and the SSR HTML carries no `data-theme` (`src/components/utils/Root.tsx:203`
  renders `<html lang="en" {...mantineHtmlProps}>` without one).
- **Emerald is the default everywhere.** `DEFAULT_THEME_ID` is `"emerald"`
  (`src/lib/themes.ts:7`). The CSS keys Emerald off bare `:root`
  (`src/styles/themes.css:1-2`), so absent `data-theme` the first paint is
  Emerald. Red-blue applies only through `:root[data-theme="red-blue"]`
  (`src/styles/themes.css:196-197,369-371`).
- **Mantine theme is rebuilt from the active theme.** `buildMantineTheme` maps
  the active theme to fonts and colors
  (`src/components/utils/ThemeProvider.tsx:46-58`, memoized at 262). A late
  theme change therefore also swaps the font.
- **In-session changes already work.** `selectTheme` applies an optimistic
  theme and saves it (`src/components/utils/ThemeProvider.tsx:239-260` with
  `saveThemeSelection` at 74-128); the effect at 221-226 applies the result.
  Only the initial load path is broken.

## Implementation steps

1. **Add the cookie name constant.** In `src/lib/themes.ts`, export
   `THEME_COOKIE_NAME = "vgclaw_theme"`. Why: the write path, the SSR read
   path, and tests must share one name; the file already holds the theme ids
   and `parseThemeId` (`src/lib/themes.ts:59-63`).

2. **Write the cookie in the server handlers.** In `src/lib/theme/server.ts`,
   import `getCookie` and `setCookie` from `@tanstack/react-start/server`
   alongside the existing `getRequestHeaders` import at :2 — that module
   re-exports both from `@tanstack/start-server-core` (verified in the
   installed packages), and this file already imports from it.
   - In the `setThemePreference` handler (`src/lib/theme/server.ts:36-38`),
     after `themePreferences.set(...)` resolves, call
     `setCookie(THEME_COOKIE_NAME, result.theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" })`.
     The value is the service's parsed theme id: `themePreferenceInputSchema`
     (`src/lib/theme/preference.ts:24-28`) stays the only validator, so the
     cookie write is grounded in the same service rather than a parallel
     implementation.
   - Also write the cookie in the `getThemePreference` handler
     (`src/lib/theme/server.ts:32-34`) with the returned theme. Why: accounts
     that saved a theme before this ticket have a database value but no cookie;
     seeding the cookie on their first signed-in visit makes their next hard
     reload flash-free.

   Cookie shape decision: name `vgclaw_theme`, `Path=/`, one-year `Max-Age`,
   `SameSite=Lax`, not HttpOnly. The cookie holds a theme id, never a secret
   (spec constraint), so HttpOnly and a secret-management path are out of
   scope.

3. **Add the SSR cookie read.** In `src/lib/theme/server.ts`, export a new GET
   server function: `getThemeCookiePreference = createServerFn({ method: "GET" })`
   whose handler returns `{ theme: parseThemeId(getCookie(THEME_COOKIE_NAME)) }`.
   Why: the root loader must resolve the theme during SSR with no session or
   database read, and `parseThemeId` (`src/lib/themes.ts:61`) turns a missing
   or invalid cookie value into `DEFAULT_THEME_ID`, which satisfies the spec's
   validation constraint.

4. **Add the root loader.** In `src/routes/__root.tsx`, add
   `loader: () => getThemeCookiePreference()` to the root Route options
   (`src/routes/__root.tsx:9-28`). The return value `{ theme }` is plain
   JSON-serializable loader data. Never edit `src/routeTree.gen.ts`; Vite
   regenerates it on the next dev run or build.

5. **Set `data-theme` on `<html>` during SSR.** In
   `src/components/utils/Root.tsx` (`RootComponent` at 201-223), read the root
   loader data with `useLoaderData({ from: "__root__" })` — that hook is
   exported by `@tanstack/react-router` (verified in the installed version), it
   avoids importing `Route` back from `__root.tsx`, which would create a
   circular import. Add `data-theme={loaderData.theme}` to the `<html>` element
   after the `{...mantineHtmlProps}` spread so the spread cannot override it
   (`src/components/utils/Root.tsx:203`). Why: the CSS selectors require the
   attribute on the root element (`src/styles/themes.css:1-2,196-197`).

6. **Seed the first client render from the same theme.** Thread the loader
   value down as an optional prop:
   - `src/components/utils/Providers.tsx`: add `initialTheme?: ThemeId` to
     `ProvidersProps` and pass it to `ThemeProvider`.
   - `src/components/utils/ThemeProvider.tsx`: add `initialTheme?: ThemeId` to
     `ThemeProviderProps` (138-145), thread it into `ThemeAccountScope`
     (154-160), and change the fallback at 213-214 to
     `isSignedIn && themeQuery.isSuccess ? parseThemeId(themeQuery.data.theme) : (initialTheme ?? DEFAULT_THEME_ID)`.
   - `src/components/utils/Root.tsx`: pass `initialTheme` from the loader data
     into `<Providers>` (209).
   Why: `buildMantineTheme` and the context value then use the cookie theme at
   the first client render, so fonts and colors are correct from frame one and
   hydration matches the SSR attribute. The post-hydration effect
   (221-226) stays as is: after hydration it writes the same value the SSR
   HTML already carries. `selectTheme` and `saveThemeSelection` (239-260,
   74-128) are untouched, and each save now refreshes the cookie through the
   server handler from step 2.

7. **Add a ThemeProvider suite.** New
   `src/components/utils/ThemeProvider.test.tsx`, following the repo's
   static-markup harness (seed the `QueryClient` and render with
   `renderToStaticMarkup`, as `src/components/HeldItemSelect.test.tsx:24-65`
   does). Render a small probe component that calls `useTheme()` and prints
   `theme` into the markup. Cover three cases, all with
   `sessionOverride={{ userId: "u1", isPending: false }}` (static rendering
   runs no effects, so the override pins the session):
   - Seed `queryKeys.themePreference("u1")` with `{ theme: "red-blue" }` —
     assert the probe prints `red-blue`.
   - No seed, `initialTheme="red-blue"` — assert the probe prints `red-blue`.
     This pins the new first-render fallback.
   - No seed and no `initialTheme` — assert the probe prints `emerald`.

## Verification

- `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/theme/preference.test.ts src/lib/themes.test.ts src/components/utils/ThemeProvider.test.tsx`
  — the `--tsconfig` flag is mandatory; without it JSX suites fail with
  "React is not defined".
- `pnpm lint` — source files changed.
- `pnpm build` — the change adds a root loader, props, and exports, so the
  type graph is affected.
- `pnpm exec oxfmt src/lib/themes.ts src/lib/theme/server.ts src/routes/__root.tsx src/components/utils/Root.tsx src/components/utils/Providers.tsx src/components/utils/ThemeProvider.tsx src/components/utils/ThemeProvider.test.tsx`
- Manual runtime check (mirrors the ticket Verification bullet): sign in with
  a red-blue account, hard-reload, and confirm the first paint is already
  red-blue. Use a paint screenshot or disable CSS transitions to make the
  check decisive. Also confirm in devtools (Application → Cookies) that
  `vgclaw_theme` is set after saving a theme and after a signed-in load, and
  that a red-blue account saved before this ticket becomes flash-free from its
  next visit onward.

## Rollback and risks

- **Revert path.** Restore the six source files (`src/lib/themes.ts`,
  `src/lib/theme/server.ts`, `src/routes/__root.tsx`,
  `src/components/utils/Root.tsx`, `src/components/utils/Providers.tsx`,
  `src/components/utils/ThemeProvider.tsx`) and delete the new suite. No
  `src/lib/db/schema.ts` change, so no drizzle migration is involved.
- **Risk: cookie and database diverge.** The cookie updates on every save and
  every successful signed-in read, so a divergence self-corrects on the next
  load. A theme changed out-of-band shows the cookie value for one query round.
- **Risk: anonymous visitors with a leftover cookie.** They get their last
  chosen theme at first paint. The theme is a presentation preference, not
  account data, so this is accepted; file a follow-up ticket if review wants
  the cookie cleared on sign-out.
- **Risk: the GET-handler cookie write may not reach the browser.** It depends
  on TanStack Start forwarding `Set-Cookie` on server-function responses. If
  the manual self-heal check shows it is not applied, file a follow-up ticket
  to seed the cookie from the client after a successful preference load; never
  fold that into this plan.
- **Follow-up worth filing:** "Clear `vgclaw_theme` on sign-out", only if the
  anonymous-cookie behavior above is judged undesirable.

## Completion log

**Executed:** 2026-12-21 on branch `VG-022-theme-flash-on-load`.

### What changed

- **Cookie name shared:** `src/lib/themes.ts` exports
  `THEME_COOKIE_NAME = "vgclaw_theme"`.
- **Server cookie writes:** `src/lib/theme/server.ts` writes the cookie in the
  `getThemePreference` and `setThemePreference` handlers. The cookie uses
  `Path=/`, a one-year `Max-Age`, and `SameSite=Lax`.
- **SSR cookie read:** `src/lib/theme/server.ts` exports
  `getThemeCookiePreference`. It parses the cookie value with `parseThemeId`.
- **Root loader and `<html>` attribute:** `src/routes/__root.tsx` loads
  `getThemeCookiePreference()`. `src/components/utils/Root.tsx` reads the
  loader data and sets `data-theme` on `<html>` after the Mantine spread.
- **First client render:** `src/components/utils/Providers.tsx` and
  `src/components/utils/ThemeProvider.tsx` pass and use `initialTheme`. A
  successful preference query still wins over the initial value.
- **New suite:** `src/components/utils/ThemeProvider.test.tsx` covers the
  seeded query, the `initialTheme` fallback, and the emerald fallback.

### Deviations and notes

- **Worktree location:** `opencode.worktree_create` created a worktree in the
  `vgclaw-opencode` repository instead of `vgclaw`. The lane runs in a
  `git worktree` checkout at
  `/Users/jordanrust/source/ferrousaurus/vgclaw.worktrees/VG-022-theme-flash-on-load`.
- **Test environment:** The new suite seeds a dummy varlock env blob before it
  imports `ThemeProvider`. This is needed because the theme server module reads
  `ENV` at import time under tsx. The pattern matches
  `src/lib/chats/storage.test.ts` and `src/lib/redis/client.test.ts`.
- **Build environment:** The first `pnpm build` failed because the fresh
  worktree has no `.env` values for the six required variables. This is the
  same gap tracked by VG-050. The rerun used non-secret placeholder values and
  passed.
- **Manual runtime check:** This check is pending the developer's accept
  review. It needs a running dev server, a signed-in red-blue account, and
  browser cookie inspection. The ticket stays `in-progress`.

### Verification evidence

- **Focused suites:** `pnpm exec tsx --test --tsconfig tsconfig.app.json src/lib/theme/preference.test.ts src/lib/themes.test.ts src/components/utils/ThemeProvider.test.tsx` passed with exit 0 (16 tests passed).
- **Lint:** `pnpm lint` passed with exit 0 (`oxlint` and `react-doctor` found no issues).
- **Build:** `pnpm build` exited 1 before placeholder env injection because the fresh worktree lacks the six required varlock variables. The rerun with non-secret placeholder values for `REDIS_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET` passed with exit 0.
- **Format:** `pnpm exec oxfmt src/lib/themes.ts src/lib/theme/server.ts src/routes/__root.tsx src/components/utils/Root.tsx src/components/utils/Providers.tsx src/components/utils/ThemeProvider.tsx src/components/utils/ThemeProvider.test.tsx` passed with exit 0.
- **Manual runtime check:** Not run from the worktree; pending the developer's accept review. The check covers red-blue first paint on hard reload, `vgclaw_theme` after save and signed-in load, and a previously saved account turning flash-free.
