import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupBattleData } from "#vgclaw/lib/teams/advisor-tools/lookup.ts";
import { createFakeResolver } from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

const resolver = createFakeResolver();

test("exact query with search filters is rejected before any mode dispatch", async () => {
  const rejected = await lookupBattleData({ query: "Ice Beam", limit: 5 }, resolver);
  assert.equal(rejected.status, "invalid_input");
  assert.equal(rejected.reason, "filters_with_exact_query");
  assert.equal(rejected.mode, undefined);
  assert.equal(rejected.truncated, undefined);
  assert.match(rejected.message as string, /limit/);
});

test("filter-free query still returns the exact move detail with mode lookup", async () => {
  const found = await lookupBattleData({ query: "Ice Beam" }, resolver);
  assert.equal(found.status, "found");
  assert.equal(found.mode, "lookup");
  assert.equal(found.truncated, undefined);
  assert.equal(found.kind, "move");
  assert.equal(found.canonicalName, "Ice Beam");
  const detail = found.data as { kind: string; canonicalName: string };
  assert.equal(detail.kind, "move");
  assert.equal(detail.canonicalName, "Ice Beam");
});

test("true search without a query still returns search results with mode search", async () => {
  const search = await lookupBattleData({ kind: "species", learnsMove: "Ice Beam" }, resolver);
  assert.equal(search.status, "search_results");
  assert.equal(search.mode, "search");
  assert.ok((search.results as unknown[]).length > 0);
});

test("every filter field alongside a query is rejected", async () => {
  for (const filters of [
    { types: ["Fire"] },
    { category: "Special" as const },
    { learnsMove: "Ice Beam" },
    { ability: "Some Ability" },
    { limit: 2 },
  ]) {
    const rejected = await lookupBattleData({ query: "Ice Beam", ...filters }, resolver);
    assert.equal(rejected.status, "invalid_input");
    assert.equal(rejected.reason, "filters_with_exact_query");
    assert.equal(rejected.mode, undefined);
    assert.equal(rejected.truncated, undefined);
  }

  const abilityRejected = await lookupBattleData(
    { query: "Ice Beam", ability: "Some Ability" },
    resolver,
  );
  assert.equal(abilityRejected.status, "invalid_input");
  assert.equal(abilityRejected.reason, "filters_with_exact_query");
  assert.match(abilityRejected.message as string, /ability/);
});
