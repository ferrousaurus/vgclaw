import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePikalyticsChampionsHtml } from "#vgclaw/lib/teams/advisor-tools/metagame.ts";
import { readBoundedResponseText } from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";
import { createDefaultPokeApiResolver } from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import { sampleHtmlPage } from "#vgclaw/lib/teams/advisor-tools/test-helpers.ts";

test("bounded reader handles chunked oversize and PokeAPI resolver handles null/wrong-shape/oversize", async () => {
  let cancelled = false;
  const chunk = new Uint8Array(6).fill(49);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(chunk);
      controller.enqueue(chunk);
      controller.enqueue(chunk);
      controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const chunked = new Response(stream, { status: 200, headers: { "content-type": "text/plain" } });
  const bounded = await readBoundedResponseText(chunked, 10);
  assert.equal(bounded.status, "too_large");
  assert.equal(cancelled, true);

  const nullResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        new Response("null", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof fetch,
  });
  const nullBody = await nullResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(nullBody.status, "unavailable");
  if (nullBody.status === "unavailable") {
    assert.equal(nullBody.reason, "unexpected_response_shape");
  }

  const arrayResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof fetch,
  });
  const arrayBody = await arrayResolver({
    kind: "move",
    locator: { type: "slug", slug: "protect" },
  });
  assert.equal(arrayBody.status, "unavailable");
  if (arrayBody.status === "unavailable") {
    assert.equal(arrayBody.reason, "unexpected_response_shape");
  }

  const wrongShapeResolver = createDefaultPokeApiResolver({
    fetchImpl: (() =>
      Promise.resolve(
        Response.json(
          { id: "135", name: "sitrus-berry" },
          {
            status: 200,
          },
        ),
      )) as typeof fetch,
  });
  const wrongShape = await wrongShapeResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(wrongShape.status, "unavailable");
  if (wrongShape.status === "unavailable") {
    assert.equal(wrongShape.reason, "unexpected_response_shape");
  }

  const invalidJsonResolver = createDefaultPokeApiResolver({
    fetchImpl: (() => Promise.resolve(new Response("{bad", { status: 200 }))) as typeof fetch,
  });
  const invalidJson = await invalidJsonResolver({
    kind: "item",
    locator: { type: "slug", slug: "sitrus-berry" },
  });
  assert.equal(invalidJson.status, "unavailable");
  if (invalidJson.status === "unavailable") {
    assert.equal(invalidJson.reason, "invalid_json");
  }

  const oversizedResolver = createDefaultPokeApiResolver({
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      const big = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(150_000).fill(97));
          controller.enqueue(new Uint8Array(150_000).fill(97));
          controller.close();
        },
      });
      return new Response(big, { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
  });
  const oversized = await oversizedResolver({
    kind: "move",
    locator: { type: "slug", slug: "protect" },
  });
  assert.equal(oversized.status, "unavailable");
  if (oversized.status === "unavailable") {
    assert.equal(oversized.reason, "response_too_large");
  }

  let invalidFetched = false;
  const credentialResolver = createDefaultPokeApiResolver({
    // eslint-disable-next-line eslint/require-await -- stub typed as typeof fetch must return a Promise
    fetchImpl: (async () => {
      invalidFetched = true;
      return new Response("{}", { status: 200 });
    }) as typeof fetch,
  });
  const credential = await credentialResolver({
    kind: "item",
    locator: { type: "url", url: "https://user:pass@pokeapi.co/api/v2/item/211/" },
  });
  assert.equal(credential.status, "invalid");
  assert.equal(invalidFetched, false);
});

test("Pikalytics parser safely decodes entities and rejects impossible percentages", () => {
  const invalidEntityPage = sampleHtmlPage().replace(
    '<span class="home-card-name">Rillaboom</span>',
    '<span class="home-card-name">&#x110000;Rillaboom</span>',
  );
  const decoded = parsePikalyticsChampionsHtml(invalidEntityPage, 1);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.entries.length, 1);
    assert.ok(decoded.entries[0].speciesName.includes("Rillaboom"));
    assert.ok(decoded.entries[0].speciesName.includes("\uFFFD"));
  }
  const badPercentPage = sampleHtmlPage()
    .replace('data-usage="53.0"', 'data-usage="150"')
    .replace('data-win="50.7"', 'data-win="120"');
  const bounded = parsePikalyticsChampionsHtml(badPercentPage, 5);
  assert.equal(bounded.ok, true);
  if (bounded.ok) {
    assert.equal(
      bounded.entries.some((entry) => entry.speciesName === "Rillaboom"),
      false,
    );
    const sneasler = bounded.entries.find((entry) => entry.speciesName === "Sneasler");
    assert.ok(sneasler);
    assert.equal(sneasler.winPercent, null);
  }
  const allInvalid = parsePikalyticsChampionsHtml(
    sampleHtmlPage().replaceAll(/data-usage="[^"]*"/g, 'data-usage="150"'),
    5,
  );
  assert.equal(allInvalid.ok, false);
});
