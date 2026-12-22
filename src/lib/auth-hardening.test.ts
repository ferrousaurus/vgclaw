import { buildAuthHardening } from "#vgclaw/lib/auth-hardening.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("pins rate limiting on with the callback custom rule", () => {
  const hardening = buildAuthHardening("http://localhost:5173");
  assert.equal(hardening.rateLimit.enabled, true);
  assert.deepEqual(hardening.rateLimit.customRules["/api/auth/callback/discord"], {
    window: 60,
    max: 5,
  });
});

test("trusted origins equals the passed app URL", () => {
  const hardening = buildAuthHardening("https://app.example.test");
  assert.deepEqual(hardening.trustedOrigins, ["https://app.example.test"]);
});

test("secure cookies are enabled only for https URLs", () => {
  assert.equal(buildAuthHardening("https://app.example.test").advanced.useSecureCookies, true);
  assert.equal(buildAuthHardening("http://localhost:5173").advanced.useSecureCookies, false);
});

test("cookie sameSite is pinned to lax", () => {
  const hardening = buildAuthHardening("http://localhost:5173");
  assert.equal(hardening.advanced.defaultCookieAttributes.sameSite, "lax");
});
