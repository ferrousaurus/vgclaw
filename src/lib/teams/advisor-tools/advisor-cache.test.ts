import assert from "node:assert/strict";
import { test } from "node:test";
import type { HttpCacheRedis } from "#vgclaw/lib/http-cache.ts";
import {
  getMetagameSnapshot,
  pikalyticsChampionsUrl,
} from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { createDefaultPokeApiResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import { sampleHtmlPage } from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

class FakeRedis implements HttpCacheRedis {
  status = "ready";
  entries = new Map<string, string>();
  setCalls: { key: string; expiryMode: string; expirySeconds: number }[] = [];

  async get(key: string): Promise<string | null> {
    return this.entries.get(key) ?? null;
  }

  async set(key: string, value: string, expiryMode: "EX", expirySeconds: number): Promise<unknown> {
    this.setCalls.push({ key, expiryMode, expirySeconds });
    this.entries.set(key, value);
    return "OK";
  }
}

test("Pikalytics snapshot caches full HTML before per-call limit slicing and keeps truthful retrievedAt", async () => {
  const redis = new FakeRedis();
  let fetches = 0;
  let currentTime = "2026-12-15T00:00:00.000Z";
  const fetchImpl = (async () => {
    fetches += 1;
    return new Response(sampleHtmlPage(), {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }) as typeof fetch;
  const deps = {
    fetchImpl,
    redis,
    expirySeconds: 86_400,
    now: () => new Date(currentTime),
  };

  const first = await getMetagameSnapshot({ battleFormat: "doubles" }, { limit: 1 }, deps);
  assert.equal(first.status, "ok");
  if (first.status !== "ok") {
    return;
  }
  assert.equal(first.entries.length, 1);
  assert.equal(first.retrievedAt, "2026-12-15T00:00:00.000Z");
  assert.equal(fetches, 1);
  assert.equal(redis.setCalls.length, 1);
  assert.equal(redis.setCalls[0]?.expiryMode, "EX");
  assert.equal(redis.setCalls[0]?.expirySeconds, 86_400);
  assert.ok(redis.setCalls[0]?.key.includes(`:pikalytics:${pikalyticsChampionsUrl}`));
  assert.ok([...redis.entries.values()][0]?.includes("Heatran"));

  currentTime = "2026-12-15T01:00:00.000Z";
  const second = await getMetagameSnapshot({ battleFormat: "doubles" }, { limit: 3 }, deps);
  assert.equal(second.status, "ok");
  if (second.status !== "ok") {
    return;
  }
  assert.equal(second.entries.length, 3);
  assert.equal(second.retrievedAt, "2026-12-15T00:00:00.000Z");
  assert.equal(fetches, 1);
});

test("default PokeAPI resolver refetches after Redis entry expiry instead of using a local Map", async () => {
  const redis = new FakeRedis();
  let fetches = 0;
  const resolver = createDefaultPokeApiResolver({
    redis,
    expirySeconds: 30,
    fetchImpl: (async () => {
      fetches += 1;
      return new Response(
        JSON.stringify({
          id: 182,
          name: "protect",
          type: { name: "normal" },
          damage_class: { name: "status" },
          power: null,
          accuracy: null,
          pp: 10,
          priority: 4,
          target: { name: "user" },
          effect_entries: [{ short_effect: "Protects the user.", language: { name: "en" } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });
  const request = {
    kind: "move" as const,
    locator: { type: "slug" as const, slug: "protect" },
  };

  const first = await resolver(request);
  const second = await resolver(request);
  assert.equal(first.status, "ok");
  assert.equal(second.status, "ok");
  assert.equal(fetches, 1);

  redis.entries.clear();
  const third = await resolver(request);
  assert.equal(third.status, "ok");
  assert.equal(fetches, 2);
});
