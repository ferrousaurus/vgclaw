import assert from "node:assert/strict";
import { test } from "node:test";
import { queryKeys, queryKeyRoots } from "#vgclaw/lib/query-keys.ts";

test("account-scoped keys nest under their clearing roots", () => {
  assert.deepEqual(queryKeys.accountStatus("user-1"), ["account-status", "user-1"]);
  assert.deepEqual(queryKeys.accountStatus(null), ["account-status", null]);
  assert.deepEqual(queryKeys.adminPendingUsers(), ["admin", "pending-users"]);
  assert.deepEqual(queryKeys.themePreference("user-1"), ["theme-preference", "user-1"]);
});

test("team keys nest list, detail, and chats under one root", () => {
  assert.deepEqual(queryKeys.teamsList(), ["teams", "list"]);
  assert.deepEqual(queryKeys.team("team-1"), ["teams", "team-1"]);
  assert.deepEqual(queryKeys.teamChats("team-1"), ["teams", "team-1", "chats"]);
  assert.deepEqual(queryKeys.teamChat("team-1", "chat-1"), ["teams", "team-1", "chats", "chat-1"]);
});

test("the teams list key does not prefix team detail or chat keys", () => {
  const listPath = queryKeys.teamsList().join("/");
  const isPrefixed = (key: readonly unknown[]) => key.slice(0, 2).join("/") === listPath;
  assert.equal(isPrefixed(queryKeys.team("team-1")), false);
  assert.equal(isPrefixed(queryKeys.teamChats("team-1")), false);
  assert.equal(isPrefixed(queryKeys.teamChat("team-1", "chat-1")), false);
});

test("root prefixes are prefixes of their scoped keys", () => {
  for (const scoped of [queryKeys.accountStatus("user-1"), queryKeys.accountStatus(null)]) {
    assert.deepEqual(
      scoped.slice(0, queryKeyRoots.accountStatus.length),
      queryKeyRoots.accountStatus,
    );
  }

  assert.deepEqual(
    queryKeys.adminPendingUsers().slice(0, queryKeyRoots.admin.length),
    queryKeyRoots.admin,
  );
  assert.deepEqual(
    queryKeys.themePreference("user-1").slice(0, queryKeyRoots.themePreference.length),
    queryKeyRoots.themePreference,
  );

  for (const scoped of [
    queryKeys.teamsList(),
    queryKeys.team("team-1"),
    queryKeys.teamChat("t", "c"),
  ]) {
    assert.deepEqual(scoped.slice(0, queryKeyRoots.teams.length), queryKeyRoots.teams);
  }
});
