import assert from "node:assert/strict";
import { test } from "node:test";
import { DISCORD_SIGN_IN_CALLBACK_URL } from "#vgclaw/components/utils/AuthModal.tsx";

test("DISCORD_SIGN_IN_CALLBACK_URL is the pinned same-origin root path", () => {
  assert.equal(DISCORD_SIGN_IN_CALLBACK_URL, "/");
  assert.doesNotMatch(DISCORD_SIGN_IN_CALLBACK_URL, /^[a-z][a-z0-9+.-]*:/i);
  assert.equal(DISCORD_SIGN_IN_CALLBACK_URL.startsWith("//"), false);
});
