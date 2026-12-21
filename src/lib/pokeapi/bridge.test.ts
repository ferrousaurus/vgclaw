import assert from "node:assert/strict";
import { test } from "node:test";
import type { HttpCacheRedis } from "#vgclaw/lib/http-cache.ts";
import {
  fetchPokeApiBridgeResource,
  resolvePokeApiBridgePath,
} from "#vgclaw/lib/pokeapi/bridge.ts";

class FakeRedis implements HttpCacheRedis {
  status = "ready";
  entries = new Map<string, string>();
  setCalls: { key: string; expiryMode: string; expirySeconds: number }[] = [];

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.entries.get(key) ?? null);
  }

  // eslint-disable-next-line eslint/require-await -- implements HttpCacheRedis; set returns a Promise
  async set(key: string, value: string, expiryMode: "EX", expirySeconds: number): Promise<unknown> {
    this.setCalls.push({ key, expiryMode, expirySeconds });
    this.entries.set(key, value);
    return "OK";
  }
}

test("PokeAPI bridge path validation allows only fixed-origin v2 GET paths and bounded query keys", () => {
  assert.deepEqual(resolvePokeApiBridgePath("/api/v2/pokemon/25/"), {
    url: "https://pokeapi.co/api/v2/pokemon/25/",
    pathAndQuery: "/api/v2/pokemon/25/",
  });
  assert.deepEqual(resolvePokeApiBridgePath("/api/v2/pokemon/25/encounters"), {
    url: "https://pokeapi.co/api/v2/pokemon/25/encounters",
    pathAndQuery: "/api/v2/pokemon/25/encounters",
  });
  assert.deepEqual(resolvePokeApiBridgePath("/api/v2/pokemon/?limit=20&offset=0&q=pika"), {
    url: "https://pokeapi.co/api/v2/pokemon/?limit=20&offset=0&q=pika",
    pathAndQuery: "/api/v2/pokemon/?limit=20&offset=0&q=pika",
  });
  const spacedQuery = resolvePokeApiBridgePath("/api/v2/pokemon/?q=mr%20mime");
  assert.ok(spacedQuery);
  assert.equal(new URL(spacedQuery.url).searchParams.get("q"), "mr mime");
  const utf8Query = resolvePokeApiBridgePath("/api/v2/pokemon/?q=pok%C3%A9mon");
  assert.ok(utf8Query);
  assert.equal(new URL(utf8Query.url).searchParams.get("q"), "pokémon");

  for (const invalid of [
    "",
    "https://pokeapi.co/api/v2/pokemon/25/",
    "https://evil.example/api/v2/pokemon/25/",
    "/api/v1/pokemon/25/",
    "/api/v2/../item/1/",
    "/api/v2/pokemon//25/",
    "/api/v2/pokemon/../25/",
    "/api/v2/pokemon/%32%35/",
    "/api/v2/pokemon/25/#fragment",
    "/api/v2/pokemon/?evil=1",
    "/api/v2/pokemon/?limit=-1",
    "/api/v2/pokemon/?limit=1&limit=2",
    "/api/v2/pokemon/?q=%00",
    "/api/v2/pokemon/?q=%0A",
    `/api/v2/${"a".repeat(1100)}/`,
  ]) {
    assert.equal(resolvePokeApiBridgePath(invalid), null, invalid);
  }
});

test("PokeAPI bridge caches successful responses with provider URL key and configured expiry", async () => {
  const redis = new FakeRedis();
  let fetches = 0;
  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
  const fetchImpl = (async () => {
    fetches += 1;
    return Response.json(
      { id: 25, name: "pikachu" },
      {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  }) as typeof fetch;
  const deps = {
    redis,
    fetchImpl,
    expirySeconds: 77,
    now: () => new Date("2026-12-15T00:00:00.000Z"),
  };

  const first = await fetchPokeApiBridgeResource("/api/v2/pokemon/25/", deps);
  assert.deepEqual(first, {
    status: "ok",
    statusCode: 200,
    body: '{"id":25,"name":"pikachu"}',
    contentType: "application/json; charset=utf-8",
  });
  assert.equal(fetches, 1);
  assert.equal(redis.setCalls[0]?.expiryMode, "EX");
  assert.equal(redis.setCalls[0]?.expirySeconds, 77);
  assert.ok(redis.setCalls[0]?.key.includes(":pokeapi:https://pokeapi.co/api/v2/pokemon/25/"));

  const second = await fetchPokeApiBridgeResource("/api/v2/pokemon/25/", deps);
  assert.deepEqual(second, first);
  assert.equal(fetches, 1);

  await fetchPokeApiBridgeResource("/api/v2/pokemon/25/encounters", deps);
  assert.equal(fetches, 2);

  const invalid = await fetchPokeApiBridgeResource("https://evil.example/", deps);
  assert.deepEqual(invalid, { status: "invalid" });
  assert.equal(fetches, 2);

  const notFound = await fetchPokeApiBridgeResource("/api/v2/pokemon/999999/", {
    redis,
    expirySeconds: 77,
    fetchImpl: (() => Promise.resolve(new Response("not found", { status: 404 }))) as typeof fetch,
  });
  assert.deepEqual(notFound, { status: "http_error", statusCode: 404 });
});

test("PokeAPI bridge caches array responses such as encounters", async () => {
  const redis = new FakeRedis();
  let fetches = 0;
  const encounters = [{ location_area: { name: "route-1" }, version_details: [] }];
  // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
  const fetchImpl = (async () => {
    fetches += 1;
    return Response.json(encounters, {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const deps = { redis, fetchImpl, expirySeconds: 60 };

  const first = await fetchPokeApiBridgeResource("/api/v2/pokemon/25/encounters", deps);
  const second = await fetchPokeApiBridgeResource("/api/v2/pokemon/25/encounters", deps);
  assert.equal(first.status, "ok");
  assert.deepEqual(second, first);
  assert.equal(fetches, 1);
  assert.equal(redis.setCalls.length, 1);
});
