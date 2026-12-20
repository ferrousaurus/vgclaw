import assert from "node:assert/strict";
import { test } from "node:test";
import { getHealthApiHandler } from "./health";

test("health response is healthy and not cached", async () => {
  const response = getHealthApiHandler();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "healthy" });
});
