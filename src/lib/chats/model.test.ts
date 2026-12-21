import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveChatModel } from "#vgclaw/lib/chats/model.ts";

const defaultModel = "nvidia/nemotron-3-ultra-550b-a55b:free";

test("no selection resolves to the default model", () => {
  assert.deepEqual(
    resolveChatModel({ selection: null, model: null, hasGrant: false }, defaultModel),
    {
      status: "ok",
      model: defaultModel,
    },
  );
});

test("a selected, granted, active model resolves to that model", () => {
  assert.deepEqual(
    resolveChatModel(
      {
        selection: { modelId: "model-1" },
        model: { openrouterId: "openai/gpt-6-astra", status: "active" },
        hasGrant: true,
      },
      defaultModel,
    ),
    { status: "ok", model: "openai/gpt-6-astra" },
  );
});

test("a removed selection fails with model_removed", () => {
  assert.deepEqual(
    resolveChatModel(
      {
        selection: { modelId: "model-1" },
        model: { openrouterId: "openai/gpt-6-astra", status: "removed" },
        hasGrant: true,
      },
      defaultModel,
    ),
    { status: "model_removed" },
  );
});

test("a selection whose catalog row is missing fails with model_removed", () => {
  assert.deepEqual(
    resolveChatModel(
      { selection: { modelId: "model-1" }, model: null, hasGrant: true },
      defaultModel,
    ),
    { status: "model_removed" },
  );
});

test("a disabled selection fails with model_disabled", () => {
  assert.deepEqual(
    resolveChatModel(
      {
        selection: { modelId: "model-1" },
        model: { openrouterId: "openai/gpt-6-astra", status: "disabled" },
        hasGrant: true,
      },
      defaultModel,
    ),
    { status: "model_disabled" },
  );
});

test("an active selection without a grant fails with grant_revoked", () => {
  assert.deepEqual(
    resolveChatModel(
      {
        selection: { modelId: "model-1" },
        model: { openrouterId: "openai/gpt-6-astra", status: "active" },
        hasGrant: false,
      },
      defaultModel,
    ),
    { status: "grant_revoked" },
  );
});
