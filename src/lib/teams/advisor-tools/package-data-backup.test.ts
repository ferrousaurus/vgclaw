import assert from "node:assert/strict";
import { test } from "node:test";
import type { HttpCacheRedis } from "#vgclaw/lib/http-cache.ts";
import { checkTeamLegality } from "#vgclaw/lib/teams/advisor-tools/legality.ts";
import { lookupBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
import { makeRoster, makeSlot } from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";
import { movesByKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  createReferenceResolver,
  resolveSpecies,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  createDefaultPokeApiResolver,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";

test("named package move/ability/item lookups do not call PokeAPI backup", async () => {
  let calls = 0;
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async () => {
    calls += 1;
    return { status: "not_found" };
  };
  const reference = createReferenceResolver(resolver);
  const move = await reference.resolveMove("Protect");
  const ability = await reference.resolveAbility("Prankster");
  const item = await reference.resolveItem("Sitrus Berry");
  assert.equal(move.status, "ok");
  assert.equal(ability.status, "ok");
  assert.equal(item.status, "ok");
  assert.equal(calls, 0);
  if (move.status === "ok") {
    assert.equal(move.referenceSource, "package");
    assert.equal(move.packageAvailability, "in_reference_dataset");
  }
});

test("unknown package move can resolve bounded validated PokeAPI backup details without claiming Champions availability", async () => {
  const calls: string[] = [];
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async (request) => {
    const locator = request.locator.type === "url" ? request.locator.url : request.locator.slug;
    calls.push(`${request.kind}:${locator}`);
    if (request.kind === "move" && locator.includes("future-move")) {
      return {
        status: "ok",
        kind: "move",
        name: "future-move",
        id: 999,
        canonicalUrl: "https://pokeapi.co/api/v2/move/999/",
        displayName: "Future Move",
        details: {
          kind: "move",
          type: "fire",
          category: "Special",
          power: 110,
          accuracy: 95,
          pp: 8,
          priority: 0,
          target: "all-opponents",
          effect: "Hits both opponents.",
        },
      };
    }
    return { status: "not_found" };
  };
  const reference = createReferenceResolver(resolver);
  const resolved = await reference.resolveMove("Future Move");
  assert.equal(resolved.status, "ok");
  if (resolved.status === "ok") {
    assert.equal(resolved.canonicalName, "Future Move");
    assert.equal(resolved.referenceSource, "pokeapi_backup");
    assert.equal(resolved.packageAvailability, "not_in_reference_dataset");
    assert.equal(resolved.editorUrl, "https://pokeapi.co/api/v2/move/999/");
    assert.equal(resolved.entry.type, "Fire");
    assert.equal(resolved.entry.category, "Special");
    assert.equal(resolved.entry.power, 110);
    assert.equal(resolved.entry.accuracy, 95);
    assert.equal(resolved.entry.pp, 8);
    assert.equal(resolved.entry.target, "all-opponents");
    assert.equal(resolved.entry.effect, "Hits both opponents.");
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0], "move:future-move");
  assert.equal("Future Move" in movesByKey, false);
});

test("PokeAPI lookup results are reclassified and known package entries win conflicts in every fallback path", async () => {
  let calls = 0;
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async () => {
    calls += 1;
    return {
      status: "ok",
      kind: "move",
      name: "protect",
      id: 182,
      canonicalUrl: "https://pokeapi.co/api/v2/move/182/",
      displayName: "Protect",
      details: {
        kind: "move",
        type: "fire",
        category: "Special",
        power: 999,
        accuracy: 5,
        pp: 1,
        priority: 0,
        target: "normal",
        effect: "Conflicting API text.",
      },
    };
  };
  const reference = createReferenceResolver(resolver);
  const packageProtect = movesByKey.Protect;
  for (const input of [
    "Alias Move",
    "https://pokeapi.co/api/v2/move/alias-move/",
    "https://pokeapi.co/api/v2/move/999/",
  ]) {
    const resolved = await reference.resolveMove(input);
    assert.equal(resolved.status, "ok");
    if (resolved.status === "ok") {
      assert.equal(resolved.canonicalName, "Protect");
      assert.equal(resolved.assetKey, "Protect");
      assert.equal(resolved.referenceSource, "package");
      assert.equal(resolved.packageAvailability, "in_reference_dataset");
      assert.equal(resolved.entry.type, packageProtect.type);
      assert.equal(resolved.entry.category, packageProtect.category);
      assert.equal(resolved.entry.power, packageProtect.power);
      assert.equal(resolved.entry.accuracy, packageProtect.accuracy);
      assert.equal(resolved.entry.effect, packageProtect.effect);
    }
  }
  assert.ok(calls >= 3);
  const lookup = await lookupBattleData({ query: "Alias Move", kind: "move" }, reference);
  assert.equal(lookup.status, "found");
  if (lookup.status === "found") {
    assert.equal(lookup.canonicalName, "Protect");
    const data = lookup.data as {
      type: string;
      category: string;
      power: number | null;
      referenceSource: string;
      packageAvailability: string;
    };
    assert.equal(data.type, packageProtect.type);
    assert.equal(data.category, packageProtect.category);
    assert.equal(data.power, packageProtect.power);
    assert.equal(data.referenceSource, "package");
    assert.equal(data.packageAvailability, "in_reference_dataset");
  }
});

test("known nonstandard package moves are not overridden by conflicting PokeAPI backup facts", async () => {
  assert.equal("Hidden Power Ice" in movesByKey, false);
  let calls = 0;
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async () => {
    calls += 1;
    return {
      status: "ok",
      kind: "move",
      name: "hidden-power-ice",
      id: 999,
      canonicalUrl: "https://pokeapi.co/api/v2/move/999/",
      displayName: "Hidden Power Ice",
      details: {
        kind: "move",
        type: "fire",
        category: "Physical",
        power: 999,
        accuracy: 5,
        pp: 1,
        priority: 0,
        target: "normal",
        effect: "Conflicting API text.",
      },
    };
  };
  const reference = createReferenceResolver(resolver);
  const named = await reference.resolveMove("Hidden Power Ice");
  assert.equal(named.status, "not_in_reference_snapshot");
  if (named.status === "not_in_reference_snapshot") {
    assert.equal(named.canonicalName, "Hidden Power Ice");
    assert.equal(named.reason, "move_known_to_dex_but_absent_from_reference_snapshot");
  }
  assert.equal(calls, 0);
  const numericUrl = await reference.resolveMove("https://pokeapi.co/api/v2/move/999/");
  assert.equal(numericUrl.status, "not_in_reference_snapshot");
  if (numericUrl.status === "not_in_reference_snapshot") {
    assert.equal(numericUrl.canonicalName, "Hidden Power Ice");
  }
  assert.equal(calls, 1);
});

test("PokeAPI backup reports bounded unavailable and missing outcomes for absent package resources", async () => {
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const noDetails: PokeApiResourceResolver = async () => ({
    status: "ok",
    kind: "move",
    name: "future-move",
    id: 999,
    canonicalUrl: "https://pokeapi.co/api/v2/move/999/",
  });
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const missing: PokeApiResourceResolver = async () => ({ status: "not_found" });
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const unavailable: PokeApiResourceResolver = async () => ({
    status: "unavailable",
    reason: "timeout",
  });
  const noDetailsReference = createReferenceResolver(noDetails);
  const urlNoDetails = await noDetailsReference.resolveMove("https://pokeapi.co/api/v2/move/999/");
  assert.equal(urlNoDetails.status, "resolution_unavailable");
  if (urlNoDetails.status === "resolution_unavailable") {
    assert.equal(urlNoDetails.reason, "pokeapi_backup_details_unavailable");
  }
  const missingReference = createReferenceResolver(missing);
  const missingUrl = await missingReference.resolveMove("https://pokeapi.co/api/v2/move/999/");
  assert.equal(missingUrl.status, "unknown_reference");
  if (missingUrl.status === "unknown_reference") {
    assert.equal(missingUrl.reason, "pokeapi_resource_not_found");
  }
  const unavailableReference = createReferenceResolver(unavailable);
  const unavailableUrl = await unavailableReference.resolveMove(
    "https://pokeapi.co/api/v2/move/999/",
  );
  assert.equal(unavailableUrl.status, "resolution_unavailable");
  if (unavailableUrl.status === "resolution_unavailable") {
    assert.equal(unavailableUrl.reason, "timeout");
  }
  const unknownSpecies = resolveSpecies("Futuremon");
  assert.equal(unknownSpecies.status, "unknown_reference");
});

test("PokeAPI backup entries do not assert package learnset legality", async () => {
  // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
  const resolver: PokeApiResourceResolver = async (request) => {
    const locator = request.locator.type === "url" ? request.locator.url : request.locator.slug;
    if (request.kind === "move" && locator.includes("future-move")) {
      return {
        status: "ok",
        kind: "move",
        name: "future-move",
        id: 999,
        canonicalUrl: "https://pokeapi.co/api/v2/move/999/",
        displayName: "Future Move",
        details: {
          kind: "move",
          type: "fire",
          category: "Special",
          power: 110,
          accuracy: 95,
          pp: 8,
          priority: 0,
          target: "all-opponents",
          effect: "Hits both opponents.",
        },
      };
    }
    return { status: "not_found" };
  };
  const slot = makeSlot("Venusaur", {
    ability: "Overgrow",
    item: "Sitrus Berry",
    moves: ["Protect", "Future Move", null, null],
  });
  const legality = await checkTeamLegality(
    { roster: makeRoster([slot]), battleFormat: "doubles" },
    { resolver: createReferenceResolver(resolver) },
  );
  assert.equal(legality.teamStatus, "unknown");
  assert.equal(legality.summary.errors, 0);
  assert.ok(
    legality.issues.some(
      (issue) =>
        issue.code === "move_package_availability_unknown" &&
        issue.severity === "unknown" &&
        issue.field === "moves[2]",
    ),
  );
  assert.ok(!legality.issues.some((issue) => issue.code === "move_not_in_learnset"));
});

test("realistic lowercase PokeAPI move response drives lookup backup end to end", async () => {
  let fetches = 0;
  const resolver = createDefaultPokeApiResolver({
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      fetches += 1;
      return Response.json(
        {
          id: 999,
          name: "future-move",
          type: { name: "fire" },
          damage_class: { name: "special" },
          power: 110,
          accuracy: 95,
          pp: 8,
          priority: 0,
          target: { name: "all-opponents" },
          effect_entries: [
            {
              short_effect: "Hits both opponents.",
              language: { name: "en" },
            },
          ],
        },
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });
  const reference = createReferenceResolver(resolver);
  const lookup = await lookupBattleData({ query: "Future Move", kind: "move" }, reference);
  assert.equal(fetches, 1);
  assert.equal(lookup.status, "found");
  if (lookup.status === "found") {
    assert.equal(lookup.canonicalName, "Future Move");
    const data = lookup.data as {
      type: string;
      category: string;
      power: number | null;
      accuracy: number | null;
      referenceSource: string;
      packageAvailability: string;
    };
    assert.equal(data.type, "Fire");
    assert.equal(data.category, "Special");
    assert.equal(data.power, 110);
    assert.equal(data.accuracy, 95);
    assert.equal(data.referenceSource, "pokeapi_backup");
    assert.equal(data.packageAvailability, "not_in_reference_dataset");
  }
});

test("default PokeAPI resolver validates, parses bounded details, and caches backup lookups through Redis", async () => {
  let fetches = 0;
  const store = new Map<string, string>();
  const setCalls: { key: string; expiryMode: string; expirySeconds: number }[] = [];
  const redis: HttpCacheRedis = {
    status: "ready",
    get: (key) => Promise.resolve(store.get(key) ?? null),
    // eslint-disable-next-line eslint/require-await -- implements HttpCacheRedis; set returns a Promise
    set: async (key, value, expiryMode, expirySeconds) => {
      store.set(key, value);
      setCalls.push({ key, expiryMode, expirySeconds });
      return "OK";
    },
  };
  const resolver = createDefaultPokeApiResolver({
    redis,
    expirySeconds: 604_800,
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      fetches += 1;
      return Response.json(
        {
          id: 999,
          name: "future-move",
          names: [{ name: "Future Move", language: { name: "en" } }],
          type: { name: "fire" },
          damage_class: { name: "special" },
          power: 110,
          accuracy: 95,
          pp: 8,
          priority: 0,
          target: { name: "all-opponents" },
          effect_entries: [
            {
              short_effect: "Hits both opponents.",
              language: { name: "en" },
            },
          ],
        },
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });
  const request = {
    kind: "move" as const,
    locator: { type: "url" as const, url: "https://pokeapi.co/api/v2/move/999/" },
  };
  const first = await resolver(request);
  const second = await resolver(request);
  assert.equal(first.status, "ok");
  assert.equal(second.status, "ok");
  assert.equal(fetches, 1);
  assert.equal(setCalls.length, 1);
  assert.equal(setCalls[0]?.expiryMode, "EX");
  assert.equal(setCalls[0]?.expirySeconds, 604_800);
  assert.ok(setCalls[0]?.key.includes(":pokeapi:https://pokeapi.co/api/v2/move/999/"));
  assert.equal(store.size, 1);
  if (first.status === "ok") {
    assert.equal(first.displayName, "Future Move");
    assert.deepEqual(first.details, {
      kind: "move",
      type: "fire",
      category: "Special",
      power: 110,
      accuracy: 95,
      pp: 8,
      priority: 0,
      target: "all-opponents",
      effect: "Hits both opponents.",
    });
  }
});
