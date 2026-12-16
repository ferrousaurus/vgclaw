import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_THEME_ID,
  getThemeDefinition,
  isThemeId,
  parseThemeId,
  THEME_IDS,
  themes,
} from "#vgclaw/lib/themes.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("themes registry defines emerald as default and red-blue as distinct option", () => {
  assert.equal(DEFAULT_THEME_ID, "emerald");
  assert.deepEqual(THEME_IDS, ["emerald", "red-blue"]);
  assert.deepEqual(
    themes.map((t) => t.id),
    ["emerald", "red-blue"],
  );

  for (const theme of themes) {
    assert.ok(theme.label.trim().length > 0);
    assert.ok(theme.subtitle.trim().length > 0);
    assert.ok(theme.description.trim().length > 0);
    assert.ok(theme.fontFamily.trim().length > 0);
    assert.equal(theme.mantineColors.length, 10);
  }

  assert.notEqual(
    getThemeDefinition("emerald").fontFamily,
    getThemeDefinition("red-blue").fontFamily,
  );
});

test("isThemeId and parseThemeId validate strictly and fall back to emerald", () => {
  assert.equal(isThemeId("emerald"), true);
  assert.equal(isThemeId("red-blue"), true);
  assert.equal(isThemeId("gold"), false);
  assert.equal(isThemeId(""), false);
  assert.equal(isThemeId(null), false);
  assert.equal(isThemeId(123), false);

  assert.equal(parseThemeId("emerald"), "emerald");
  assert.equal(parseThemeId("red-blue"), "red-blue");
  assert.equal(parseThemeId("invalid"), "emerald");
  assert.equal(parseThemeId(undefined), "emerald");
  assert.equal(parseThemeId(null), "emerald");
});

test("themes.css defines identical --ui-* token sets for emerald and red-blue", () => {
  const css = fs.readFileSync(path.join(repoRoot, "src/styles/themes.css"), "utf8");

  const emeraldStart = css.indexOf('[data-theme="emerald"] {');
  const redBlueStart = css.indexOf('[data-theme="red-blue"] {');
  assert.ok(emeraldStart !== -1, "Missing [data-theme='emerald'] block");
  assert.ok(redBlueStart !== -1, "Missing [data-theme='red-blue'] block");

  const emeraldBlock = css.slice(emeraldStart, redBlueStart);
  const redBlueBlock = css.slice(redBlueStart, css.indexOf("html,", redBlueStart));

  const extractTokens = (block: string) =>
    new Set(Array.from(block.matchAll(/--ui-[a-z0-9-]+(?=\s*:)/g), (match) => match[0]));

  const emeraldTokens = extractTokens(emeraldBlock);
  const redBlueTokens = extractTokens(redBlueBlock);

  assert.ok(emeraldTokens.size >= 50, "Expected comprehensive --ui-* token set");

  const missingInRedBlue = [...emeraldTokens].filter((token) => !redBlueTokens.has(token));
  const extraInRedBlue = [...redBlueTokens].filter((token) => !emeraldTokens.has(token));

  assert.deepEqual(
    missingInRedBlue,
    [],
    `Missing tokens in red-blue: ${missingInRedBlue.join(", ")}`,
  );
  assert.deepEqual(extraInRedBlue, [], `Extra tokens in red-blue: ${extraInRedBlue.join(", ")}`);

  // Verify red-blue disables text-shadows and emerald bevels
  assert.match(redBlueBlock, /--ui-text-shadow-title:\s*none;/);
  assert.match(redBlueBlock, /--ui-text-shadow-body:\s*none;/);
  assert.match(redBlueBlock, /--ui-bevel-paper:\s*none;/);
  assert.match(redBlueBlock, /--ui-bevel-topbar:\s*none;/);
  assert.doesNotMatch(css, /filter:\s*grayscale/i);
});

test("no legacy --em- tokens or EmeraldCommon imports remain in src/", () => {
  const srcDir = path.join(repoRoot, "src");
  const files: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  }

  walk(srcDir);

  for (const file of files) {
    if (file.endsWith("themes.test.ts")) continue;
    const content = fs.readFileSync(file, "utf8");
    assert.equal(content.includes("--em-"), false, `Legacy --em- token found in ${file}`);
    assert.equal(
      content.includes("EmeraldCommon"),
      false,
      `Legacy EmeraldCommon import found in ${file}`,
    );
  }
});
