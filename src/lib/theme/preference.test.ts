import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createThemePreferenceService,
  themePreferenceInputSchema,
  type ThemeSession,
} from "#vgclaw/lib/theme/preference.ts";

const headers = new Headers();

test("validation accepts only registered theme ids", () => {
  assert.deepEqual(themePreferenceInputSchema.parse({ theme: "emerald" }), {
    theme: "emerald",
  });
  assert.deepEqual(themePreferenceInputSchema.parse({ theme: "red-blue" }), {
    theme: "red-blue",
  });

  for (const theme of [
    undefined,
    null,
    0,
    "",
    "red_blue",
    "Red-Blue",
    " red-blue",
    "midnight",
    ["emerald"],
    { id: "emerald" },
  ]) {
    assert.equal(
      themePreferenceInputSchema.safeParse({ theme }).success,
      false,
      `expected ${JSON.stringify(theme)} to be rejected`,
    );
  }
});

test("unauthenticated reads return the default without touching storage", async () => {
  let loads = 0;
  const service = createThemePreferenceService({
    getSession: async () => null,
    loadTheme: async () => {
      loads++;
      return "red-blue";
    },
    saveTheme: async () => {},
  });

  assert.deepEqual(await service.get(headers), { theme: "emerald" });
  assert.equal(loads, 0);
});

test("authenticated reads use the session user's stored theme and fall back safely", async () => {
  const requested: string[] = [];
  let stored: unknown = "red-blue";
  const service = createThemePreferenceService({
    getSession: async () => ({ user: { id: "user-1", approved: false } }),
    loadTheme: async (userId) => {
      requested.push(userId);
      return stored;
    },
    saveTheme: async () => {},
  });

  assert.deepEqual(await service.get(headers), { theme: "red-blue" });
  assert.deepEqual(requested, ["user-1"]);

  for (const invalid of [undefined, null, "", "unknown", 42, ["red-blue"]]) {
    stored = invalid;
    assert.deepEqual(await service.get(headers), { theme: "emerald" });
  }
  assert.deepEqual(requested, [
    "user-1",
    "user-1",
    "user-1",
    "user-1",
    "user-1",
    "user-1",
    "user-1",
  ]);
});

test("invalid writes are rejected before session lookup or storage", async () => {
  let sessions = 0;
  let saves = 0;
  const service = createThemePreferenceService({
    getSession: async () => {
      sessions++;
      return { user: { id: "user-1" } };
    },
    loadTheme: async () => "emerald",
    saveTheme: async () => {
      saves++;
    },
  });

  await assert.rejects(() => service.set(headers, { theme: "midnight" }));
  await assert.rejects(() => service.set(headers, {}));
  await assert.rejects(() => service.set(headers, null));
  assert.equal(sessions, 0);
  assert.equal(saves, 0);
});

test("unauthenticated writes are rejected without changing storage", async () => {
  let saves = 0;
  const service = createThemePreferenceService({
    getSession: async () => null,
    loadTheme: async () => "emerald",
    saveTheme: async () => {
      saves++;
    },
  });

  await assert.rejects(() => service.set(headers, { theme: "red-blue" }), /Authentication/);
  assert.equal(saves, 0);
});

test("authenticated writes update only the session user, including pending accounts", async () => {
  const saved: Array<{ userId: string; theme: string }> = [];
  const service = createThemePreferenceService({
    getSession: async (): Promise<ThemeSession> => ({
      user: { id: "session-user", approved: false, isAdmin: false },
    }),
    loadTheme: async () => "emerald",
    saveTheme: async (userId, theme) => {
      saved.push({ userId, theme });
    },
  });

  const result = await service.set(headers, {
    theme: "red-blue",
    userId: "someone-else",
  });

  assert.deepEqual(result, { theme: "red-blue" });
  assert.deepEqual(saved, [{ userId: "session-user", theme: "red-blue" }]);
});
