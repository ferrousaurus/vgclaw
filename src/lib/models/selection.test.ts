import assert from "node:assert/strict";
import { test } from "node:test";
import type { AccountAccess } from "#vgclaw/lib/account-access.ts";
import type { UserChatCaps } from "#vgclaw/lib/chats/caps.ts";
import {
  getMyChatModelsForCaller,
  setMyChatModelForCaller,
  type MyChatModel,
  type MyChatModelsStore,
} from "#vgclaw/lib/models/selection.ts";

const caps: UserChatCaps = {
  ratePerMinute: 10,
  dailySpendCapCents: 500,
  maxConcurrentStreams: 2,
};

function approvedAccess(id: string): AccountAccess {
  return { id, isAdmin: false, approved: true, discordUsername: null, chatCaps: caps };
}

const accessFor =
  (access: AccountAccess | null): (() => Promise<AccountAccess | null>) =>
  () =>
    Promise.resolve(access);

function forbiddenStore(): MyChatModelsStore {
  const touch = (name: string): never => {
    throw new Error(`store.${name} must not run before the account gate passes`);
  };
  return {
    listGrantedActive() {
      return touch("listGrantedActive");
    },
    readSelection() {
      return touch("readSelection");
    },
    writeSelection() {
      return touch("writeSelection");
    },
    clearSelection() {
      return touch("clearSelection");
    },
  };
}

test("an unauthenticated caller gets unauthenticated and the store is never touched", async () => {
  assert.deepEqual(await getMyChatModelsForCaller(accessFor(null), forbiddenStore()), {
    status: "unauthenticated",
  });
  assert.deepEqual(
    await setMyChatModelForCaller(accessFor(null), forbiddenStore(), {
      kind: "model",
      modelId: "model-1",
    }),
    { status: "unauthenticated" },
  );
});

test("an unapproved caller gets pending and the store is never touched", async () => {
  const pending: AccountAccess = {
    ...approvedAccess("pending"),
    approved: false,
  };

  assert.deepEqual(await getMyChatModelsForCaller(accessFor(pending), forbiddenStore()), {
    status: "pending",
  });
  assert.deepEqual(
    await setMyChatModelForCaller(accessFor(pending), forbiddenStore(), { kind: "default" }),
    { status: "pending" },
  );
});

type MemoryState = {
  models: MyChatModel[];
  selection: string | null;
  writes: string[];
  clears: number;
};

function memoryStore(state: MemoryState): MyChatModelsStore {
  return {
    listGrantedActive() {
      return Promise.resolve([...state.models]);
    },
    readSelection() {
      return Promise.resolve(state.selection === null ? null : { modelId: state.selection });
    },
    writeSelection(userId, modelId) {
      state.writes.push(`${userId}:${modelId}`);
      return Promise.resolve();
    },
    clearSelection() {
      state.clears += 1;
      return Promise.resolve();
    },
  };
}

const grantedModel: MyChatModel = {
  id: "model-1",
  openrouterId: "openai/gpt-6-astra",
  displayName: "GPT-6 Astra",
};

function seedState(): MemoryState {
  return { models: [grantedModel], selection: "model-1", writes: [], clears: 0 };
}

test("a caller reads their granted models and current selection", async () => {
  const state = seedState();
  assert.deepEqual(
    await getMyChatModelsForCaller(accessFor(approvedAccess("trainer")), memoryStore(state)),
    {
      status: "ok",
      models: [grantedModel],
      selection: "model-1",
    },
  );

  state.selection = null;
  assert.deepEqual(
    await getMyChatModelsForCaller(accessFor(approvedAccess("trainer")), memoryStore(state)),
    { status: "ok", models: [grantedModel], selection: null },
  );
});

test("a caller selects a granted model, and anything else is not_found", async () => {
  const state = seedState();
  state.selection = null;
  const store = memoryStore(state);

  assert.deepEqual(
    await setMyChatModelForCaller(accessFor(approvedAccess("trainer")), store, {
      kind: "model",
      modelId: "model-1",
    }),
    { status: "ok" },
  );
  assert.deepEqual(state.writes, ["trainer:model-1"]);

  // A model that exists in the catalog but is not granted (or was granted
  // and then disabled, so it left the granted-active list) is rejected.
  assert.deepEqual(
    await setMyChatModelForCaller(accessFor(approvedAccess("trainer")), store, {
      kind: "model",
      modelId: "model-2",
    }),
    { status: "not_found" },
  );
  assert.deepEqual(state.writes, ["trainer:model-1"]);
});

test("choosing the default clears the stored selection", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(
    await setMyChatModelForCaller(accessFor(approvedAccess("trainer")), store, {
      kind: "default",
    }),
    { status: "ok" },
  );
  assert.equal(state.clears, 1);
  assert.deepEqual(state.writes, []);
});
