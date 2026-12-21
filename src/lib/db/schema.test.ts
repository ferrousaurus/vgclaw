import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { user, userChatCaps } from "#vgclaw/lib/db/schema.ts";
import { THEME_IDS } from "#vgclaw/lib/themes.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const drizzleDir = path.join(repoRoot, "drizzle");

function parseThemeIds(list: string): string[] {
  return Array.from(list.matchAll(/'(?<id>[^']*)'/g), (match) => match.groups?.id ?? "");
}

test("user_theme_check allows exactly the registered theme ids", () => {
  const checks = getTableConfig(user).checks.filter(
    (constraint) => constraint.name === "user_theme_check",
  );
  assert.equal(checks.length, 1);

  const query = new PgDialect().sqlToQuery(checks[0].value);
  const match = query.sql.match(/"user"\."theme" in \((?<themeList>[^)]*)\)/);
  assert.ok(match, `Unexpected check SQL: ${query.sql}`);
  assert.deepEqual(parseThemeIds(match.groups?.themeList ?? ""), [...THEME_IDS]);
});

function latestThemeMigration(): { dir: string; sql: string } {
  const migrationDirs = fs
    .readdirSync(drizzleDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const migrations = migrationDirs
    .map((dir) => {
      const sqlPath = path.join(drizzleDir, dir, "migration.sql");
      return fs.existsSync(sqlPath) ? { dir, sql: fs.readFileSync(sqlPath, "utf8") } : null;
    })
    .filter((migration): migration is { dir: string; sql: string } => migration !== null);

  const themeMigrations = migrations.filter((migration) =>
    migration.sql.includes('CONSTRAINT "user_theme_check"'),
  );
  assert.ok(themeMigrations.length > 0, "Expected a migration for user_theme_check");

  // Indexing (not .at(-1)) on purpose: this function's return type is
  // non-optional, and .at(-1) would widen it to { dir: string; sql: string } | undefined.
  // eslint-disable-next-line unicorn/prefer-at
  return themeMigrations[themeMigrations.length - 1];
}

test("latest user_theme_check migration matches the registered theme ids", () => {
  const latest = latestThemeMigration();
  assert.match(
    latest.sql,
    /DROP CONSTRAINT "user_theme_check"/,
    `Migration ${latest.dir} must replace the existing constraint`,
  );

  const match = latest.sql.match(
    /ADD CONSTRAINT "user_theme_check" CHECK \("theme" in \((?<themeList>[^)]*)\)\)/,
  );
  assert.ok(match, `Could not find user_theme_check in migration ${latest.dir}`);
  assert.deepEqual(
    parseThemeIds(match.groups?.themeList ?? ""),
    [...THEME_IDS],
    `Migration ${latest.dir} must allow every registered theme`,
  );
});

test("latest theme migration resets every existing user theme to emerald before enforcing", () => {
  const latest = latestThemeMigration();
  const update = latest.sql.match(/UPDATE "user" SET "theme" = 'emerald';/);
  assert.ok(update, `Migration ${latest.dir} must reset existing user themes to emerald`);

  const updateIndex = update.index ?? -1;
  const addConstraintIndex = latest.sql.indexOf('ADD CONSTRAINT "user_theme_check"');
  assert.ok(addConstraintIndex !== -1, `Migration ${latest.dir} must enforce user_theme_check`);
  assert.ok(
    updateIndex > -1 && updateIndex < addConstraintIndex,
    `Migration ${latest.dir} must reset themes before enforcing the new constraint`,
  );
});

test("user_chat_caps stores money as integer cents and one row per user", () => {
  const config = getTableConfig(userChatCaps);
  assert.equal(config.name, "user_chat_caps");
  const columns = new Map(config.columns.map((column) => [column.name, column]));
  assert.equal(columns.get("user_id")?.primary, true);
  for (const name of ["rate_per_minute", "daily_spend_cap_cents", "max_concurrent_streams"]) {
    assert.equal(columns.get(name)?.columnType, "PgInteger", `${name} must be an integer column`);
  }
  assert.ok(columns.has("created_at"));
  assert.ok(columns.has("updated_at"));
});

test("the user_chat_caps migration ships migration.sql and snapshot.json together", () => {
  const migrationDirs = fs
    .readdirSync(drizzleDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const matches = migrationDirs.filter((dir) => {
    const sqlPath = path.join(drizzleDir, dir, "migration.sql");
    return (
      fs.existsSync(sqlPath) &&
      fs.readFileSync(sqlPath, "utf8").includes('CREATE TABLE "user_chat_caps"')
    );
  });

  assert.equal(matches.length, 1, "Expected one user_chat_caps migration");
  for (const dir of matches) {
    assert.ok(
      fs.existsSync(path.join(drizzleDir, dir, "snapshot.json")),
      `Migration ${dir} must include snapshot.json`,
    );
  }
});
