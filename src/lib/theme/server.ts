import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeaders, setCookie } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { auth } from "#vgclaw/lib/auth.ts";
import db from "#vgclaw/lib/db/client.ts";
import { user } from "#vgclaw/lib/db/schema.ts";
import {
  createThemePreferenceService,
  themePreferenceInputSchema,
} from "#vgclaw/lib/theme/preference.ts";
import { parseThemeId, THEME_COOKIE_NAME } from "#vgclaw/lib/themes.ts";

const themePreferences = createThemePreferenceService({
  getSession: (headers) => auth.api.getSession({ headers }),
  loadTheme: async (userId) => {
    const [row] = await db.select({ theme: user.theme }).from(user).where(eq(user.id, userId));

    return row?.theme;
  },
  saveTheme: async (userId, theme) => {
    const [updated] = await db
      .update(user)
      .set({ theme })
      .where(eq(user.id, userId))
      .returning({ id: user.id });

    if (updated === undefined) {
      throw new Error("Unable to save theme preference: user not found.");
    }
  },
});

export const getThemePreference = createServerFn({ method: "GET" }).handler(async () => {
  const result = await themePreferences.get(getRequestHeaders());
  setCookie(THEME_COOKIE_NAME, result.theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return result;
});

export const setThemePreference = createServerFn({ method: "POST" })
  .validator(themePreferenceInputSchema)
  .handler(async ({ data }) => {
    const result = await themePreferences.set(getRequestHeaders(), data);
    setCookie(THEME_COOKIE_NAME, result.theme, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return result;
  });

export const getThemeCookiePreference = createServerFn({ method: "GET" }).handler(() => ({
  theme: parseThemeId(getCookie(THEME_COOKIE_NAME)),
}));
