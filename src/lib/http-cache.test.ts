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

const differentQueryOptions: HttpCacheOptions = {
  ...baseOptions,
  url: "https://pokeapi.co/api/v2/pokemon/?limit=2&q=pika",
};

const differentProviderOptions: HttpCacheOptions = { ...baseOptions, provider: "pikalytics" };

test("http response cache namespaces full URLs, uses configured EX seconds, and refetches after expiry", async () => {
  const { redis, capturedInits, deps, fetchCount, advance } = createRefetchHarness();

  const first = await fetchCachedHttpResponse(baseOptions, deps);
  assert.equal(first.ok, true);
  if (!first.ok) {
    return;
  }
  assert.equal(first.body, '{"fetch":1}');
  assert.equal(first.cacheHit, false);
  assert.equal(first.fetchedAt, "2026-12-15T00:00:00.000Z");
  assert.equal(fetchCount(), 1);
  assert.equal(capturedInits[0]?.method, "GET");
  assert.equal(capturedInits[0]?.redirect, "error");
  assert.deepEqual(capturedInits[0]?.headers, { accept: "application/json" });
  assert.ok(capturedInits[0]?.signal instanceof AbortSignal);
  assert.equal(redis.setCalls[0]?.expiryMode, "EX");
  assert.equal(redis.setCalls[0]?.expirySeconds, 45);
  assert.equal(redis.setCalls[0]?.key, httpCacheKey("pokeapi", baseOptions.url));

  advance(44);
  const cached = await fetchCachedHttpResponse(baseOptions, deps);
  assert.equal(cached.ok, true);
  if (!cached.ok) {
    return;
  }
  assert.equal(cached.body, '{"fetch":1}');
  assert.equal(cached.cacheHit, true);
  assert.equal(cached.fetchedAt, "2026-12-15T00:00:00.000Z");
  assert.equal(fetchCount(), 1);

  const queryResult = await fetchCachedHttpResponse(differentQueryOptions, deps);
  assert.equal(queryResult.ok, true);
  assert.equal(fetchCount(), 2);
  assert.notEqual(
    httpCacheKey("pokeapi", differentQueryOptions.url),
    httpCacheKey("pokeapi", baseOptions.url),
  );

  await fetchCachedHttpResponse(differentProviderOptions, deps);
  assert.equal(fetchCount(), 3);

  advance(2);
  const refetched = await fetchCachedHttpResponse(baseOptions, deps);
  assert.equal(refetched.ok, true);
  if (!refetched.ok) {
    return;
  }
  assert.equal(refetched.cacheHit, false);
  assert.equal(refetched.fetchedAt, "2026-12-15T00:00:46.000Z");
  assert.equal(fetchCount(), 4);
  assert.equal(
    redis.setCalls.filter((call) => call.key === httpCacheKey("pokeapi", baseOptions.url)).length,
    2,
  );
});

test("http response cache shares one upstream fetch across concurrent misses", async () => {
  const harness = createRefetchHarness({ holdFirstFetch: true });
  const first = fetchCachedHttpResponse(baseOptions, harness.deps);
  const second = fetchCachedHttpResponse(baseOptions, harness.deps);
  await delay(0);
  assert.equal(harness.fetchCount(), 1);
  harness.releaseFirstFetch();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(harness.fetchCount(), 1);
  assert.equal(harness.redis.setCalls.length, 1);
  assert.ok(firstResult.ok && firstResult.body === '{"fetch":1}' && !firstResult.cacheHit);
  assert.ok(secondResult.ok && secondResult.body === '{"fetch":1}' && !secondResult.cacheHit);
});

test("http response cache does not cache a failed fetch for later callers", async () => {
  const harness = createRefetchHarness({ failFirstFetch: true });
  const first = await fetchCachedHttpResponse(baseOptions, harness.deps);
  assert.deepEqual(first, { ok: false, reason: "network_error" });
  assert.equal(harness.fetchCount(), 1);
  const retried = await fetchCachedHttpResponse(baseOptions, harness.deps);
  assert.equal(harness.fetchCount(), 2);
  assert.ok(retried.ok && retried.body === '{"fetch":2}' && !retried.cacheHit);
});

test("http response cache reads Redis before joining the in-flight map", async () => {
  const harness = createRefetchHarness({ holdFirstFetch: true });
  const miss = fetchCachedHttpResponse(baseOptions, harness.deps);
  await delay(0);
  assert.equal(harness.fetchCount(), 1);
  harness.redis.entries.set(httpCacheKey("pokeapi", baseOptions.url), {
    value: JSON.stringify({
      version: 1,
      statusCode: 200,
      body: '{"from":"redis"}',
      contentType: "application/json",
      fetchedAt: "2026-12-15T00:00:00.000Z",
    }),
    expiresAt: 9999,
  });
  const hit = await fetchCachedHttpResponse(baseOptions, harness.deps);
  assert.equal(harness.fetchCount(), 1);
  assert.ok(hit.ok && hit.cacheHit && hit.body === '{"from":"redis"}');
  harness.releaseFirstFetch();
  const missResult = await miss;
  assert.equal(harness.fetchCount(), 1);
  assert.ok(missResult.ok && !missResult.cacheHit);
});

test("http response cache never caches redirects, upstream errors, oversize reads, or timeouts", async () => {
  const run = async (fetchImpl: typeof fetch, options: Partial<HttpCacheOptions> = {}) => {
    const redis = new FakeRedis();
    const result = await fetchCachedHttpResponse(
      { ...baseOptions, ...options },
      { redis, fetchImpl },
    );
    return { redis, result };
  };

  let errorFetches = 0;
  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
  const upstreamErrorFetch = (async () => {
    errorFetches += 1;
    return new Response("nope", { status: 503 });
  }) as typeof fetch;
  const errorRedis = new FakeRedis();
  const errorFirst = await fetchCachedHttpResponse(baseOptions, {
    redis: errorRedis,
    fetchImpl: upstreamErrorFetch,
  });
  assert.deepEqual(errorFirst, { ok: false, reason: "http_error", statusCode: 503 });
  assert.equal(errorRedis.setCalls.length, 0);
  await fetchCachedHttpResponse(baseOptions, { redis: errorRedis, fetchImpl: upstreamErrorFetch });
  assert.equal(errorFetches, 2);

  const redirectResponse = new Response('{"ok":true}', { status: 200 });
  Object.defineProperty(redirectResponse, "redirected", { value: true });
  const redirect = await run((() => Promise.resolve(redirectResponse)) as typeof fetch);
  assert.deepEqual(redirect.result, { ok: false, reason: "redirect_blocked" });
  assert.equal(redirect.redis.setCalls.length, 0);

  const tooLarge = await run(
    (() =>
      Promise.resolve(
        new Response("{}", {
          status: 200,
          headers: { "content-length": "5000" },
        }),
      )) as typeof fetch,
    { maxBytes: 10 },
  );
  assert.deepEqual(tooLarge.result, { ok: false, reason: "response_too_large" });
  assert.equal(tooLarge.redis.setCalls.length, 0);

  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch; throw must reject
  const timeout = await run((async () => {
    const error = new Error("timed out");
    error.name = "TimeoutError";
    throw error;
  }) as typeof fetch);
  assert.deepEqual(timeout.result, { ok: false, reason: "timeout" });
  assert.equal(timeout.redis.setCalls.length, 0);

  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch; throw must reject
  const network = await run((async () => {
    throw new TypeError("network down");
  }) as typeof fetch);
  assert.deepEqual(network.result, { ok: false, reason: "network_error" });
  assert.equal(network.redis.setCalls.length, 0);

  const wrongType = await run(
    (() =>
      Promise.resolve(
        new Response("{}", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof fetch,
    { contentTypeIncludes: "text/html" },
  );
  assert.deepEqual(wrongType.result, { ok: false, reason: "unexpected_content_type" });
  assert.equal(wrongType.redis.setCalls.length, 0);
});

test("http response cache falls back safely on invalid cached JSON and Redis failures without offline queuing", async () => {
  const redis = new FakeRedis();
  let fetches = 0;
  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
  const fetchImpl = (async () => {
    fetches += 1;
    return Response.json(
      { fetch: fetches },
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  }) as typeof fetch;

  redis.entries.set(httpCacheKey("pokeapi", baseOptions.url), {
    value: "{not valid cache json",
    expiresAt: 9999,
  });
  const afterInvalidJson = await fetchCachedHttpResponse(baseOptions, { redis, fetchImpl });
  assert.equal(afterInvalidJson.ok, true);
  assert.equal(fetches, 1);
  assert.equal(redis.setCalls.length, 1);
  const cachedAfterRepair = await fetchCachedHttpResponse(baseOptions, { redis, fetchImpl });
  assert.equal(cachedAfterRepair.ok, true);
  if (cachedAfterRepair.ok) {
    assert.equal(cachedAfterRepair.cacheHit, true);
  }
  assert.equal(fetches, 1);

  const failingRedis = new FakeRedis();
  failingRedis.failGet = true;
  failingRedis.failSet = true;
  const redisFailure = await fetchCachedHttpResponse(baseOptions, {
    redis: failingRedis,
    fetchImpl,
  });
  assert.equal(redisFailure.ok, true);
  assert.equal(fetches, 2);

  const offlineRedis = new FakeRedis();
  offlineRedis.status = "end";
  const offline = await fetchCachedHttpResponse(baseOptions, {
    redis: offlineRedis,
    fetchImpl,
  });
  assert.equal(offline.ok, true);
  assert.equal(fetches, 3);
  assert.equal(offlineRedis.getCalls.length, 0);
  assert.equal(offlineRedis.setCalls.length, 0);
});

test("http response cache enforces UTF-8 byte bounds and per-consumer validation on shared cache hits", async () => {
  const key = httpCacheKey("pokeapi", baseOptions.url);
  const fetchedAt = "2026-12-15T00:00:00.000Z";
  const storeEntry = (redis: FakeRedis, body: string, contentType: string) => {
    redis.entries.set(key, {
      value: JSON.stringify({ version: 1, statusCode: 200, body, contentType, fetchedAt }),
      expiresAt: 9999,
    });
  };

  const multibyteRedis = new FakeRedis();
  storeEntry(multibyteRedis, "ééé", "application/json");
  let boundFetches = 0;
  const boundResult = await fetchCachedHttpResponse(
    { ...baseOptions, maxBytes: 5 },
    {
      redis: multibyteRedis,
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
      fetchImpl: (async () => {
        boundFetches += 1;
        return new Response("{}", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch,
    },
  );
  assert.equal(boundResult.ok, true);
  if (!boundResult.ok) {
    return;
  }
  assert.equal(boundResult.cacheHit, false);
  assert.equal(boundResult.body, "{}");
  assert.equal(boundFetches, 1);

  const typeRedis = new FakeRedis();
  storeEntry(typeRedis, '{"shared":true}', "application/json");
  const htmlResult = await fetchCachedHttpResponse(
    { ...baseOptions, contentTypeIncludes: "text/html" },
    {
      redis: typeRedis,
      fetchImpl: (() =>
        Promise.resolve(
          new Response("<html></html>", {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
        )) as typeof fetch,
    },
  );
  assert.equal(htmlResult.ok, true);
  if (!htmlResult.ok) {
    return;
  }
  assert.equal(htmlResult.cacheHit, false);
  assert.equal(htmlResult.body, "<html></html>");

  const validatorRedis = new FakeRedis();
  storeEntry(validatorRedis, '{"shared":true}', "application/json");
  let validatorFetches = 0;
  const validatorResult = await fetchCachedHttpResponse(
    { ...baseOptions, isCacheable: ({ body }) => body.includes('"id"') },
    {
      redis: validatorRedis,
      // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
      fetchImpl: (async () => {
        validatorFetches += 1;
        return new Response('{"id":1}', {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch,
    },
  );
  assert.equal(validatorResult.ok, true);
  if (!validatorResult.ok) {
    return;
  }
  assert.equal(validatorResult.cacheHit, false);
  assert.equal(validatorResult.body, '{"id":1}');
  assert.equal(validatorFetches, 1);
});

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
