import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import {
  chatModel,
  chatModelGrant,
  chatModelSelection,
  chatModelStatuses,
  user,
  userChatCaps,
} from "#vgclaw/lib/db/schema.ts";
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

function chatModelMigration(): { dir: string; sql: string } {
  const migrationDirs = fs
    .readdirSync(drizzleDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const matches = migrationDirs.filter((dir) => {
    const sqlPath = path.join(drizzleDir, dir, "migration.sql");
    return (
      fs.existsSync(sqlPath) &&
      fs.readFileSync(sqlPath, "utf8").includes('CREATE TABLE "chat_model"')
    );
  });

  assert.equal(matches.length, 1, "Expected one chat_model migration");
  const [dir] = matches;
  return {
    dir,
    sql: fs.readFileSync(path.join(drizzleDir, dir, "migration.sql"), "utf8"),
  };
}

test("the chat model migration ships migration.sql and snapshot.json together", () => {
  const { dir } = chatModelMigration();
  assert.ok(
    fs.existsSync(path.join(drizzleDir, dir, "snapshot.json")),
    `Migration ${dir} must include snapshot.json`,
  );
});

test("the chat model migration creates the enum, the three tables, and the right keys", () => {
  const { dir, sql } = chatModelMigration();

  assert.match(
    sql,
    /CREATE TYPE "chat_model_status" AS ENUM\('active', 'disabled', 'removed'\)/,
    `Migration ${dir} must create the status enum in catalog order`,
  );
  assert.match(sql, /CREATE TABLE "chat_model"/);
  assert.match(sql, /"openrouter_id" text NOT NULL UNIQUE/);
  assert.match(sql, /"status" "chat_model_status" DEFAULT 'active'::"chat_model_status" NOT NULL/);
  assert.match(sql, /CREATE TABLE "chat_model_grant"/);
  assert.match(
    sql,
    /CONSTRAINT "chat_model_grant_pkey" PRIMARY KEY\("user_id","model_id"\)/,
    `Migration ${dir} must key a grant on (user, model)`,
  );
  assert.match(
    sql,
    /CREATE INDEX "chat_model_grant_modelId_idx" ON "chat_model_grant" \("model_id"\)/,
  );
  assert.match(sql, /CREATE TABLE "chat_model_selection"/);
  assert.match(sql, /"user_id" text PRIMARY KEY/);
  assert.ok(
    sql.match(
      /ADD CONSTRAINT "chat_model_selection_model_id_chat_model_id_fkey" FOREIGN KEY \("model_id"\) REFERENCES "chat_model"\("id"\);/,
    ),
    `Migration ${dir} must leave the selection's model reference with no ON DELETE rule`,
  );
  assert.match(
    sql,
    /ADD CONSTRAINT "chat_model_grant_user_id_user_id_fkey" FOREIGN KEY \("user_id"\) REFERENCES "user"\("id"\) ON DELETE CASCADE/,
  );
  assert.match(
    sql,
    /ADD CONSTRAINT "chat_model_grant_model_id_chat_model_id_fkey" FOREIGN KEY \("model_id"\) REFERENCES "chat_model"\("id"\) ON DELETE CASCADE/,
  );
});

test("chat_model, chat_model_grant, and chat_model_selection match the catalog contract", () => {
  const model = getTableConfig(chatModel);
  assert.equal(model.name, "chat_model");
  const modelColumns = new Map(model.columns.map((column) => [column.name, column]));
  assert.equal(modelColumns.get("openrouter_id")?.isUnique, true);
  assert.equal(modelColumns.get("openrouter_id")?.notNull, true);
  assert.equal(modelColumns.get("display_name")?.notNull, true);
  assert.equal(modelColumns.get("status")?.notNull, true);
  assert.equal(modelColumns.get("status")?.hasDefault, true);
  assert.deepEqual(chatModel.status.enumValues, [...chatModelStatuses]);
  assert.ok(modelColumns.has("created_at"));
  assert.ok(modelColumns.has("updated_at"));

  const grant = getTableConfig(chatModelGrant);
  assert.equal(grant.name, "chat_model_grant");
  const [grantPrimaryKey] = grant.primaryKeys;
  assert.ok(grantPrimaryKey, "Expected a composite primary key on chat_model_grant");
  assert.deepEqual(
    grantPrimaryKey.columns.map((column) => column.name),
    ["user_id", "model_id"],
  );

  const selection = getTableConfig(chatModelSelection);
  assert.equal(selection.name, "chat_model_selection");
  const selectionColumns = new Map(selection.columns.map((column) => [column.name, column]));
  assert.equal(selectionColumns.get("user_id")?.primary, true);
  assert.equal(selectionColumns.get("model_id")?.notNull, true);
  assert.ok(selectionColumns.has("created_at"));
  assert.ok(selectionColumns.has("updated_at"));
});
