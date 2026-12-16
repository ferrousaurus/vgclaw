import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { user } from "#vgclaw/lib/db/schema.ts";
import { THEME_IDS } from "#vgclaw/lib/themes.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const drizzleDir = path.join(repoRoot, "drizzle");

function parseThemeIds(list: string): string[] {
  return Array.from(list.matchAll(/'([^']*)'/g), (match) => match[1]);
}

test("user_theme_check allows exactly the registered theme ids", () => {
  const checks = getTableConfig(user).checks.filter(
    (constraint) => constraint.name === "user_theme_check",
  );
  assert.equal(checks.length, 1);

  const query = new PgDialect().sqlToQuery(checks[0].value);
  const match = query.sql.match(/"user"\."theme" in \(([^)]*)\)/);
  assert.ok(match, `Unexpected check SQL: ${query.sql}`);
  assert.deepEqual(parseThemeIds(match[1]), [...THEME_IDS]);
});

test("latest user_theme_check migration matches the registered theme ids", () => {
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

  const latest = themeMigrations[themeMigrations.length - 1];
  assert.match(
    latest.sql,
    /DROP CONSTRAINT "user_theme_check"/,
    `Migration ${latest.dir} must replace the existing constraint`,
  );

  const match = latest.sql.match(
    /ADD CONSTRAINT "user_theme_check" CHECK \("theme" in \(([^)]*)\)\)/,
  );
  assert.ok(match, `Could not find user_theme_check in migration ${latest.dir}`);
  assert.deepEqual(
    parseThemeIds(match[1]),
    [...THEME_IDS],
    `Migration ${latest.dir} must allow every registered theme`,
  );
});
