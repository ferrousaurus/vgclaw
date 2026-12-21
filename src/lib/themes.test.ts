import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DEFAULT_THEME_ID,
  getThemeDefinition,
  isThemeId,
  parseThemeId,
  THEME_IDS,
  themes,
} from "#vgclaw/lib/themes.ts";

const repoRoot = path.resolve(import.meta.dirname, "../..");

test("themes registry keeps emerald as default and includes only emerald and red-blue", () => {
  assert.equal(DEFAULT_THEME_ID, "emerald");
  assert.deepEqual(THEME_IDS, ["emerald", "red-blue"]);
  assert.deepEqual(
    themes.map((t) => t.id),
    THEME_IDS,
  );

  for (const theme of themes) {
    assert.ok(theme.label.trim().length > 0);
    assert.ok(theme.subtitle.trim().length > 0);
    assert.ok(theme.description.trim().length > 0);
    assert.ok(theme.fontFamily.trim().length > 0);
    assert.equal(theme.mantineColors.length, 10);
    assert.equal(getThemeDefinition(theme.id), theme);
  }

  assert.notEqual(
    getThemeDefinition("emerald").fontFamily,
    getThemeDefinition("red-blue").fontFamily,
  );
});

test("isThemeId and parseThemeId validate strictly and fall back to emerald", () => {
  for (const id of THEME_IDS) {
    assert.equal(isThemeId(id), true);
    assert.equal(parseThemeId(id), id);
  }
  assert.equal(isThemeId("gold"), false);
  assert.equal(isThemeId(""), false);
  assert.equal(isThemeId(null), false);
  assert.equal(isThemeId(123), false);

  assert.equal(parseThemeId("emerald"), "emerald");
  assert.equal(parseThemeId("red-blue"), "red-blue");
  assert.equal(parseThemeId("invalid"), "emerald");
  // eslint-disable-next-line unicorn/no-useless-undefined -- explicit undefined exercises the fallback input
  assert.equal(parseThemeId(undefined), "emerald");
  assert.equal(parseThemeId(null), "emerald");
});

test("removed themes are not registered and fall back to emerald", () => {
  for (const removed of ["black-white", "champions"]) {
    assert.equal(isThemeId(removed), false);
    assert.equal(parseThemeId(removed), "emerald");
  }
});

test("themes.css contains no blocks for removed themes", () => {
  const css = fs.readFileSync(path.join(repoRoot, "src/styles/themes.css"), "utf8");
  assert.doesNotMatch(css, /data-theme="black-white"/);
  assert.doesNotMatch(css, /data-theme="champions"/);
});

test("themes.css defines identical --ui-* token sets for every registered theme", () => {
  const css = fs.readFileSync(path.join(repoRoot, "src/styles/themes.css"), "utf8");

  const blocks = THEME_IDS.map((id) => {
    const start = css.indexOf(`[data-theme="${id}"] {`);
    assert.notEqual(start, -1, `Missing token block for ${id}`);
    return css.slice(start, css.indexOf("}", start) + 1);
  });
  const tokenSets = blocks.map(
    (block) => new Set(Array.from(block.matchAll(/--ui-[a-z0-9-]+(?=\s*:)/g), (match) => match[0])),
  );
  const [emeraldTokens] = tokenSets;
  assert.ok(emeraldTokens.size >= 50, "Expected comprehensive --ui-* token set");

  for (const [index, tokens] of tokenSets.entries()) {
    assert.deepEqual(
      [...tokens].sort(),
      [...emeraldTokens].sort(),
      `Token mismatch: ${THEME_IDS[index]}`,
    );
  }

  // Verify red-blue disables text-shadows and emerald bevels
  const [, redBlueBlock] = blocks;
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
      } else if (/\.(?:ts|tsx|css)$/.test(entry.name)) {
        files.push(fullPath);
      }
    }
  }

  walk(srcDir);

  for (const file of files) {
    if (file.endsWith("themes.test.ts")) {
      continue;
    }
    const content = fs.readFileSync(file, "utf8");
    assert.equal(content.includes("--em-"), false, `Legacy --em- token found in ${file}`);
    assert.equal(
      content.includes("EmeraldCommon"),
      false,
      `Legacy EmeraldCommon import found in ${file}`,
    );
  }
});
