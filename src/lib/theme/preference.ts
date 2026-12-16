import { z } from "zod";
import { DEFAULT_THEME_ID, parseThemeId, type ThemeId } from "#vgclaw/lib/themes.ts";

export type ThemePreference = { theme: ThemeId };

export type ThemeSession = {
  user?: { id?: unknown; approved?: unknown; isAdmin?: unknown } | null;
} | null;

export type ThemePreferenceDependencies = {
  getSession: (headers: Headers) => Promise<ThemeSession>;
  loadTheme: (userId: string) => Promise<unknown>;
  saveTheme: (userId: string, theme: ThemeId) => Promise<unknown>;
};

/**
 * The registry's parseThemeId falls back for unknown values, so a value is an
 * allowed theme id only when parsing leaves it unchanged.
 */
export function isAllowedThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && parseThemeId(value) === value;
}

export const themePreferenceInputSchema = z.object({
  theme: z.custom<ThemeId>((value) => isAllowedThemeId(value), {
    message: "Unsupported theme",
  }),
});

function sessionUserId(session: ThemeSession): string | null {
  const id = session?.user?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/**
 * Theme preference reads and writes are authorized solely by the session's
 * user id. There is no approval gate: pending accounts may choose a theme.
 * All storage access is injected so the authorization and validation rules
 * can be tested without Postgres or a running auth server.
 */
export function createThemePreferenceService({
  getSession,
  loadTheme,
  saveTheme,
}: ThemePreferenceDependencies) {
  return {
    async get(headers: Headers): Promise<ThemePreference> {
      const session = await getSession(headers);
      const userId = sessionUserId(session);

      if (userId === null) {
        return { theme: DEFAULT_THEME_ID };
      }

      return { theme: parseThemeId(await loadTheme(userId)) };
    },

    async set(headers: Headers, input: unknown): Promise<ThemePreference> {
      const { theme } = themePreferenceInputSchema.parse(input);
      const session = await getSession(headers);
      const userId = sessionUserId(session);

      if (userId === null) {
        throw new Error("Authentication is required to save a theme preference.");
      }

      await saveTheme(userId, theme);
      return { theme };
    },
  };
}
