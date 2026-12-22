import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { themes } from "#vgclaw/lib/themes.ts";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return {
        format: "module",
        shortCircuit: true,
        source: "export default new Proxy({}, { get: (_target, key) => String(key) });",
      };
    }
    if (url.endsWith("/ThemeProvider.tsx")) {
      return {
        format: "module",
        shortCircuit: true,
        source:
          'export function useTheme() { throw new Error("ThemeProvider is not used by ThemeCard"); }',
      };
    }
    return nextLoad(url, context);
  },
});

const { ThemeCard } = await import("#vgclaw/components/utils/ThemeModal.tsx");

const [themeItem] = themes;

function renderCard(selectionDisabled: boolean, isSaving: boolean) {
  return renderToStaticMarkup(
    <ThemeCard
      item={themeItem}
      isSelected={false}
      selectionDisabled={selectionDisabled}
      isSaving={isSaving}
      onSelect={() => {}}
    />,
  );
}

test("ready ThemeCard has no disabled markers", () => {
  const markup = renderCard(false, false);
  assert.ok(!markup.includes('disabled=""'));
  assert.ok(!markup.includes('aria-disabled="true"'));
});

test("loading ThemeCard stays advisory only", () => {
  const markup = renderCard(true, false);
  assert.ok(markup.includes('aria-disabled="true"'));
  assert.ok(!markup.includes('disabled=""'));
});

test("saving ThemeCard is natively disabled and keeps the disabled look", () => {
  const markup = renderCard(true, true);
  assert.ok(markup.includes('disabled=""'));
  assert.ok(markup.includes("themeCardDisabled"));
});
