import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  fetchCachedHttpResponse,
  httpCacheKey,
  isRedisQueueable,
  redisOperationTimeoutMs,
  type HttpCacheOptions,
  type HttpCacheRedis,
} from "#vgclaw/lib/http-cache.ts";

class FakeRedis implements HttpCacheRedis {
  status = "ready";
  nowSeconds = 0;
  entries = new Map<string, { value: string; expiresAt: number }>();
  getCalls: string[] = [];
  setCalls: { key: string; expiryMode: string; expirySeconds: number }[] = [];
  failGet = false;
  failSet = false;

  // eslint-disable-next-line eslint/require-await -- implements HttpCacheRedis; failure must reject
  async get(key: string): Promise<string | null> {
    this.getCalls.push(key);
    if (this.failGet) {
      throw new Error("redis get failed");
    }
    const entry = this.entries.get(key);
    if (entry === undefined) {
      return null;
    }
    if (this.nowSeconds >= entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  // eslint-disable-next-line eslint/require-await -- implements HttpCacheRedis; failure must reject
  async set(key: string, value: string, expiryMode: "EX", expirySeconds: number): Promise<unknown> {
    this.setCalls.push({ key, expiryMode, expirySeconds });
    if (this.failSet) {
      throw new Error("redis set failed");
    }
    this.entries.set(key, { value, expiresAt: this.nowSeconds + expirySeconds });
    return "OK";
  }

  advance(seconds: number) {
    this.nowSeconds += seconds;
  }
}

const baseOptions: HttpCacheOptions = {
  provider: "pokeapi",
  url: "https://pokeapi.co/api/v2/pokemon/?limit=1&q=pika",
  expirySeconds: 45,
  maxBytes: 1024,
  timeoutMs: 250,
  headers: { accept: "application/json" },
};

function createDeferred() {
  let complete!: () => void;
  // eslint-disable-next-line promise/avoid-new -- deferred gate lets the test release a held fetch
  const promise = new Promise<void>((resolve) => {
    complete = resolve;
  });
  return { promise, resolve: complete };
}

function createRefetchHarness(
  options: { holdFirstFetch?: boolean; failFirstFetch?: boolean } = {},
) {
  const redis = new FakeRedis();
  let fetches = 0;
  let nowMs = Date.parse("2026-12-15T00:00:00.000Z");
  const capturedInits: (RequestInit | undefined)[] = [];
  const firstFetchGate = createDeferred();
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    fetches += 1;
    capturedInits.push(init);
    if (fetches === 1) {
      if (options.failFirstFetch) {
        throw new TypeError("network down");
      }
      if (options.holdFirstFetch) {
        await firstFetchGate.promise;
      }
    }
    return Response.json(
      { fetch: fetches },
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  }) as typeof fetch;
  return {
    redis,
    capturedInits,
    deps: { redis, fetchImpl, now: () => new Date(nowMs) },
    fetchCount: () => fetches,
    releaseFirstFetch: () => firstFetchGate.resolve(),
    advance(seconds: number) {
      redis.advance(seconds);
      nowMs += seconds * 1000;
    },
  };
}

test("http response cache bounds stalled Redis commands and rechecks ready status before writes", async () => {
  const fetchImpl = (() =>
    Promise.resolve(
      new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )) as typeof fetch;

  const pendingGetRedis = new FakeRedis();
  // eslint-disable-next-line promise/avoid-new -- never-settling promise simulates a stalled Redis GET
  pendingGetRedis.get = () => new Promise<string | null>(() => {});
  const getStart = Date.now();
  const pendingGet = await fetchCachedHttpResponse(baseOptions, {
    redis: pendingGetRedis,
    fetchImpl,
  });
  const getElapsed = Date.now() - getStart;
  assert.equal(pendingGet.ok, true);
  assert.ok(getElapsed < redisOperationTimeoutMs * 4, `pending GET took ${getElapsed}ms`);
  assert.equal(pendingGetRedis.setCalls.length, 1);

  const pendingSetRedis = new FakeRedis();
  let setAttempted = false;
  pendingSetRedis.set = () => {
    setAttempted = true;
    // eslint-disable-next-line promise/avoid-new -- never-settling promise simulates a stalled Redis SET
    return new Promise<unknown>(() => {});
  };
  const setStart = Date.now();
  const pendingSet = await fetchCachedHttpResponse(baseOptions, {
    redis: pendingSetRedis,
    fetchImpl,
  });
  const setElapsed = Date.now() - setStart;
  assert.equal(pendingSet.ok, true);
  assert.equal(setAttempted, true);
  assert.ok(setElapsed < redisOperationTimeoutMs * 4, `pending SET took ${setElapsed}ms`);

  const statusChangingRedis = new FakeRedis();
  let statusChangingFetches = 0;
  const statusChanging = await fetchCachedHttpResponse(baseOptions, {
    redis: statusChangingRedis,
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      statusChangingFetches += 1;
      statusChangingRedis.status = "end";
      return new Response("{}", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch,
  });
  assert.equal(statusChanging.ok, true);
  assert.equal(statusChangingFetches, 1);
  assert.equal(statusChangingRedis.setCalls.length, 0);
});

test("http response cache serves a queued cache hit while Redis is connecting", async () => {
  const { redis, deps, fetchCount } = createRefetchHarness();
  redis.status = "connecting";
  assert.equal(isRedisQueueable("reconnecting"), true);
  assert.equal(isRedisQueueable("end"), false);
  redis.entries.set(httpCacheKey("pokeapi", baseOptions.url), {
    value: JSON.stringify({
      version: 1,
      statusCode: 200,
      body: '{"cached":true}',
      contentType: "application/json",
      fetchedAt: "2026-12-15T00:00:00.000Z",
    }),
    expiresAt: 9999,
  });
  const result = await fetchCachedHttpResponse(baseOptions, deps);
  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.equal(result.cacheHit, true);
  assert.equal(result.body, '{"cached":true}');
  assert.equal(fetchCount(), 0);
  assert.equal(redis.getCalls.length, 1);
  assert.equal(redis.setCalls.length, 0);
});

test("http response cache bounds queued reads and contains late rejections while connecting", async () => {
  const stalled = createRefetchHarness();
  stalled.redis.status = "connecting";
  let getAttempts = 0;
  stalled.redis.get = () => {
    getAttempts += 1;
    // eslint-disable-next-line promise/avoid-new -- never-settling promise simulates a queued GET during connect
    return new Promise<string | null>(() => {});
  };
  const start = Date.now();
  const fallback = await fetchCachedHttpResponse(baseOptions, stalled.deps);
  const elapsed = Date.now() - start;
  assert.equal(fallback.ok, true);
  if (!fallback.ok) {
    return;
  }
  assert.equal(fallback.cacheHit, false);
  assert.equal(stalled.fetchCount(), 1);
  assert.equal(getAttempts, 1);
  assert.equal(stalled.redis.setCalls.length, 1);
  assert.ok(elapsed >= redisOperationTimeoutMs - 10, `fallback happened after ${elapsed}ms`);
  assert.ok(elapsed < redisOperationTimeoutMs * 4, `fallback took ${elapsed}ms`);

  const late = createRefetchHarness();
  late.redis.status = "connecting";
  let rejectQueuedGet: ((error: Error) => void) | undefined;
  late.redis.get = () =>
    // eslint-disable-next-line promise/avoid-new -- rejects only after the timeout has won
    new Promise<string | null>((_resolve, reject) => {
      rejectQueuedGet = reject;
    });
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const result = await fetchCachedHttpResponse(baseOptions, late.deps);
    assert.equal(result.ok, true);
    if (!result.ok) {
      return;
    }
    assert.equal(result.cacheHit, false);
    assert.equal(late.fetchCount(), 1);
    assert.ok(rejectQueuedGet);
    rejectQueuedGet(new Error("queued Redis read failed late"));
    await delay(10);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});
