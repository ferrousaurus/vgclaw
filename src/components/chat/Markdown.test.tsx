import assert from "node:assert/strict";
import { test } from "node:test";
import Markdown from "#vgclaw/components/chat/Markdown.tsx";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

function render(markdown: string): string {
  return renderToStaticMarkup(createElement(Markdown, null, markdown));
}

test("a script tag renders with no script element and no executable content", () => {
  const html = render("<script>alert(1)</script>");
  assert.equal(html.includes("<script"), false);
  assert.equal(html.includes("alert(1)"), false);
});

test("a javascript: link renders as plain text with no anchor or href", () => {
  const html = render("[x](javascript:alert(1))");
  assert.equal(html.includes("<a"), false);
  assert.equal(html.includes("href"), false);
  assert.equal(html.toLowerCase().includes("javascript"), false);
  assert.equal(html.includes("<span>x</span>"), true);
});

test("a bare URL renders as a safe link in a new tab", () => {
  const html = render("https://example.com");
  assert.equal(
    html.includes(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">https://example.com</a>',
    ),
    true,
  );
});

test("a GFM table and task list keep their cells and checkboxes", () => {
  const html = render(
    [
      "| Move | Type |",
      "| --- | --- |",
      "| Protect | Normal |",
      "",
      "- [x] Done",
      "- [ ] Todo",
    ].join("\n"),
  );
  assert.equal(html.includes("<table>"), true);
  assert.equal(html.includes("<th>Move</th>"), true);
  assert.equal(html.includes("<td>Protect</td>"), true);
  assert.equal(html.includes('type="checkbox"'), true);
  assert.equal(html.includes("disabled"), true);
  assert.equal(html.includes("checked"), true);
});
