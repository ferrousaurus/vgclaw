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

const { attachStatusLogging, createRedisClient } = await import("#vgclaw/lib/redis/client.ts");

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

class FakeStatusEmitter {
  listeners = new Map<string, (() => void)[]>();

  on(event: string, listener: () => void) {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
    return this;
  }

  emit(event: string) {
    for (const listener of this.listeners.get(event) ?? []) {
      listener();
    }
  }
}

test("attachStatusLogging logs each status transition once without connection details", () => {
  const emitter = new FakeStatusEmitter();
  const infos: unknown[][] = [];
  const warns: unknown[][] = [];
  const originalInfo = console.info;
  const originalWarn = console.warn;
  console.info = (...args: unknown[]) => {
    infos.push(args);
  };
  console.warn = (...args: unknown[]) => {
    warns.push(args);
  };
  try {
    attachStatusLogging(emitter);
    emitter.emit("connecting");
    emitter.emit("ready");
    emitter.emit("reconnecting");
    emitter.emit("end");
  } finally {
    console.info = originalInfo;
    console.warn = originalWarn;
  }
  assert.deepEqual(infos, [["[redis] connecting"], ["[redis] ready"]]);
  assert.deepEqual(warns, [["[redis] reconnecting"], ["[redis] end"]]);
  assert.equal(JSON.stringify({ infos, warns }).includes(dummyRedisUrl), false);
});
