import assert from "node:assert/strict";
import { test } from "node:test";
import { createReferenceResolver } from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import { derivePokeApiSlug } from "#vgclaw/lib/teams/advisor-tools/normalization-pokeapi.ts";
import type { PokeApiResourceResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";

test("derivePokeApiSlug maps gendered Nidoran names to their PokeAPI slugs", () => {
  assert.equal(derivePokeApiSlug("Nidoran♀"), "nidoran-f");
  assert.equal(derivePokeApiSlug("Nidoran♂"), "nidoran-m");
});

test("unknown gendered move names reach the PokeAPI resolver with their exception slug", async () => {
  for (const [input, expectedSlug] of [
    ["Nidoran♀", "nidoran-f"],
    ["Nidoran♂", "nidoran-m"],
  ] as const) {
    const requests: { kind: string; slug: string }[] = [];
    // eslint-disable-next-line eslint/require-await -- PokeApiResourceResolver contract requires a Promise
    const resolver: PokeApiResourceResolver = async (request) => {
      const slug = request.locator.type === "slug" ? request.locator.slug : request.locator.url;
      requests.push({ kind: request.kind, slug });
      return { status: "not_found" };
    };
    const reference = createReferenceResolver(resolver);
    const resolved = await reference.resolveMove(input);
    assert.equal(resolved.status, "unknown_reference");
    if (resolved.status === "unknown_reference") {
      assert.equal(resolved.reason, "pokeapi_resource_not_found");
    }
    assert.deepEqual(requests, [{ kind: "move", slug: expectedSlug }]);
  }
});
