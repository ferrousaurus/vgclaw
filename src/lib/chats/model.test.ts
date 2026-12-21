import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatModelResolver } from "#vgclaw/lib/chats/model.ts";

const approvedModel = "nvidia/nemotron-3-ultra-550b-a55b:free";
const resolveModel = createChatModelResolver([approvedModel], approvedModel);

test("an unlisted X-Model header returns HTTP 400 with invalid_model", async () => {
  const result = resolveModel("openai/gpt-6-astra");
  assert.equal(result.ok, false);
  if (result.ok) {
    assert.fail("expected the unlisted model to be rejected");
  }
  assert.equal(result.response.status, 400);
  assert.deepEqual(await result.response.json(), { error: "invalid_model" });
});

test("a missing X-Model header uses the default model", () => {
  const result = resolveModel(null);
  assert.equal(result.ok, true);
  if (!result.ok) {
    assert.fail("expected the missing header to use the default model");
  }
  assert.equal(result.model, approvedModel);
});

test("a listed X-Model header is accepted", () => {
  const result = resolveModel(approvedModel);
  assert.equal(result.ok, true);
  if (!result.ok) {
    assert.fail("expected the listed model to be accepted");
  }
  assert.equal(result.model, approvedModel);
});
