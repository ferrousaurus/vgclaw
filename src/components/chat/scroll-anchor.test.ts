import assert from "node:assert/strict";
import { test } from "node:test";
import { isAnchoredToBottom } from "#vgclaw/components/chat/scroll-anchor.ts";

test("isAnchoredToBottom treats a log scrolled to the bottom as anchored", () => {
  assert.equal(isAnchoredToBottom(400, 200, 600), true);
  assert.equal(isAnchoredToBottom(480, 200, 600), true);
});

test("isAnchoredToBottom treats a log scrolled 40 px up past the threshold as unanchored", () => {
  // 40 px up is the boundary and still counts as anchored; one pixel further
  // drops the anchor.
  assert.equal(isAnchoredToBottom(360, 200, 600), true);
  assert.equal(isAnchoredToBottom(359, 200, 600), false);
  assert.equal(isAnchoredToBottom(100, 200, 600), false);
});

test("isAnchoredToBottom hits the exact threshold boundary", () => {
  assert.equal(isAnchoredToBottom(360, 200, 600, 40), true);
  assert.equal(isAnchoredToBottom(359, 200, 600, 40), false);
});

test("isAnchoredToBottom honours a custom threshold and a large scrollHeight", () => {
  assert.equal(isAnchoredToBottom(999_400, 600, 1_000_000), true);
  assert.equal(isAnchoredToBottom(999_359, 600, 1_000_000), false);
  assert.equal(isAnchoredToBottom(999_000, 600, 1_000_000, 500), true);
  assert.equal(isAnchoredToBottom(999_000, 600, 1_000_000, 100), false);
});
