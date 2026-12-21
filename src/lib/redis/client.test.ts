import assert from "node:assert/strict";
import { test } from "node:test";

// The module reads REDIS_URL through varlock's ENV at import time. Under tsx
// there is no Vite plugin, so seed a minimal pre-resolved varlock env blob
// alongside the dummy process env value.
const dummyRedisUrl = "redis://127.0.0.1:6399";
process.env.REDIS_URL = dummyRedisUrl;
process.env.__VARLOCK_ENV = JSON.stringify({
  config: { REDIS_URL: { value: dummyRedisUrl } },
  settings: {},
});

const { createRedisClient } = await import("#vgclaw/lib/redis/client.ts");

const assertNamesRedisUrl = (fn: () => unknown) => {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof Error);
  assert.match(thrown.message, /REDIS_URL/);
};

test("createRedisClient fails fast when REDIS_URL is missing or empty", () => {
  // eslint-disable-next-line unicorn/no-useless-undefined -- parameter is required and undefined exercises the missing-URL path
  assertNamesRedisUrl(() => createRedisClient(undefined));
  assertNamesRedisUrl(() => createRedisClient(""));
  assertNamesRedisUrl(() => createRedisClient("   "));
});

test("createRedisClient constructs a client when a Redis URL is present", () => {
  const client = createRedisClient(dummyRedisUrl);
  assert.equal(client.status, "connecting");
  client.disconnect();
});
