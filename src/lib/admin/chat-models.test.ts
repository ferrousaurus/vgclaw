import assert from "node:assert/strict";
import { test } from "node:test";
import { approvedAdmin, type AdminGate } from "#vgclaw/lib/admin/chat-caps.ts";
import {
  addChatModelForCaller,
  grantChatModelForCaller,
  listChatModelsForCaller,
  listGrantUsersForCaller,
  listUserGrantsForCaller,
  revokeChatModelForCaller,
  setChatModelStatusForCaller,
  type AdminChatModel,
  type AdminChatModelsStore,
  type GrantUser,
} from "#vgclaw/lib/admin/chat-models.ts";

type CallerAccess = { id: string; approved: boolean; isAdmin: boolean };

const gateFor =
  (access: CallerAccess | null): AdminGate =>
  () =>
    Promise.resolve(approvedAdmin(access));

function forbiddenStore(calls: string[]): AdminChatModelsStore {
  const touch = (name: string): never => {
    calls.push(name);
    throw new Error(`store.${name} must not run for a forbidden caller`);
  };
  return {
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async listModels() {
      return touch("listModels");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async findModelByOpenRouterId() {
      return touch("findModelByOpenRouterId");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async findModelById() {
      return touch("findModelById");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async insertModel() {
      return touch("insertModel");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async updateModelStatus() {
      return touch("updateModelStatus");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async listGrantUsers() {
      return touch("listGrantUsers");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async findGrantUserById() {
      return touch("findGrantUserById");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async listUserGrants() {
      return touch("listUserGrants");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async insertGrant() {
      return touch("insertGrant");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatModelsStore contract; touch must throw as a rejection
    async deleteGrant() {
      return touch("deleteGrant");
    },
  };
}

const forbiddenCallers: [string, CallerAccess | null][] = [
  ["an unauthenticated caller", null],
  ["an unapproved caller", { id: "pending", approved: false, isAdmin: false }],
  ["an unapproved admin", { id: "pending-admin", approved: false, isAdmin: true }],
  ["an approved non-admin", { id: "user", approved: true, isAdmin: false }],
];

for (const [label, access] of forbiddenCallers) {
  test(`${label} receives forbidden from every chat model handler`, async () => {
    const calls: string[] = [];
    const store = forbiddenStore(calls);

    assert.deepEqual(await listChatModelsForCaller(gateFor(access), store), {
      status: "forbidden",
    });
    assert.deepEqual(
      await addChatModelForCaller(gateFor(access), store, {
        openrouterId: "openai/gpt-6-astra",
        displayName: "GPT-6 Astra",
      }),
      { status: "forbidden" },
    );
    assert.deepEqual(
      await setChatModelStatusForCaller(gateFor(access), store, {
        modelId: "model-1",
        status: "disabled",
      }),
      { status: "forbidden" },
    );
    assert.deepEqual(await listGrantUsersForCaller(gateFor(access), store), {
      status: "forbidden",
    });
    assert.deepEqual(await listUserGrantsForCaller(gateFor(access), store, { userId: "trainer" }), {
      status: "forbidden",
    });
    assert.deepEqual(
      await grantChatModelForCaller(gateFor(access), store, {
        userId: "trainer",
        modelId: "model-1",
      }),
      { status: "forbidden" },
    );
    assert.deepEqual(
      await revokeChatModelForCaller(gateFor(access), store, {
        userId: "trainer",
        modelId: "model-1",
      }),
      { status: "forbidden" },
    );
    assert.deepEqual(calls, []);
  });
}

type MemoryCatalog = {
  models: AdminChatModel[];
  grants: Set<string>;
  users: GrantUser[];
};

function memoryStore(state: MemoryCatalog): AdminChatModelsStore {
  const grantKey = (userId: string, modelId: string) => `${userId}:${modelId}`;
  return {
    listModels() {
      return Promise.resolve([...state.models]);
    },
    findModelByOpenRouterId(openrouterId) {
      return Promise.resolve(
        state.models.find((model) => model.openrouterId === openrouterId) ?? null,
      );
    },
    findModelById(modelId) {
      return Promise.resolve(state.models.find((model) => model.id === modelId) ?? null);
    },
    insertModel(openrouterId, displayName) {
      const model: AdminChatModel = {
        id: `model-${state.models.length + 1}`,
        openrouterId,
        displayName,
        status: "active",
      };
      state.models.push(model);
      return Promise.resolve(model);
    },
    updateModelStatus(modelId, status) {
      const model = state.models.find((candidate) => candidate.id === modelId);
      if (model === undefined) {
        throw new Error("updateModelStatus on a missing row");
      }
      model.status = status;
      return Promise.resolve();
    },
    listGrantUsers() {
      return Promise.resolve([...state.users]);
    },
    findGrantUserById(userId) {
      return Promise.resolve(state.users.find((user) => user.id === userId) ?? null);
    },
    listUserGrants(userId) {
      return Promise.resolve(
        state.models
          .filter((model) => state.grants.has(grantKey(userId, model.id)))
          .map((model) => ({
            modelId: model.id,
            openrouterId: model.openrouterId,
            displayName: model.displayName,
            status: model.status,
          })),
      );
    },
    insertGrant(userId, modelId) {
      state.grants.add(grantKey(userId, modelId));
      return Promise.resolve();
    },
    deleteGrant(userId, modelId) {
      state.grants.delete(grantKey(userId, modelId));
      return Promise.resolve();
    },
  };
}

const admin = { id: "admin", approved: true, isAdmin: true };
const adminGate = gateFor(admin);

const trainer: GrantUser = {
  id: "trainer",
  name: "Trainer Red",
  discordUsername: "trainer_red",
  approved: true,
};

function seedState(): MemoryCatalog {
  return {
    models: [
      {
        id: "model-1",
        openrouterId: "openai/gpt-6-astra",
        displayName: "GPT-6 Astra",
        status: "active",
      },
      {
        id: "model-2",
        openrouterId: "anthropic/claude-6",
        displayName: "Claude 6",
        status: "disabled",
      },
    ],
    grants: new Set(["trainer:model-1"]),
    users: [
      trainer,
      { id: "pending", name: "Pending Blue", discordUsername: "blue", approved: false },
    ],
  };
}

test("an admin lists the catalog with statuses and the accounts with approval", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(await listChatModelsForCaller(adminGate, store), {
    status: "ok",
    models: state.models,
  });
  assert.deepEqual(await listGrantUsersForCaller(adminGate, store), {
    status: "ok",
    users: state.users,
  });
});

test("an admin adds a model as active, and duplicates or blanks are rejected", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(
    await addChatModelForCaller(adminGate, store, {
      openrouterId: "  google/gemini-3-pro  ",
      displayName: "  Gemini 3 Pro  ",
    }),
    {
      status: "ok",
      model: {
        id: "model-3",
        openrouterId: "google/gemini-3-pro",
        displayName: "Gemini 3 Pro",
        status: "active",
      },
    },
  );
  assert.deepEqual(
    await addChatModelForCaller(adminGate, store, {
      openrouterId: "google/gemini-3-pro",
      displayName: "Again",
    }),
    { status: "duplicate" },
  );
  assert.deepEqual(
    await addChatModelForCaller(adminGate, store, { openrouterId: "   ", displayName: "Blank" }),
    { status: "not_found" },
  );
});

test("an admin sets any status, and an unknown model id is not_found", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(
    await setChatModelStatusForCaller(adminGate, store, { modelId: "model-1", status: "removed" }),
    { status: "ok" },
  );
  assert.equal(state.models[0]?.status, "removed");
  assert.deepEqual(
    await setChatModelStatusForCaller(adminGate, store, {
      modelId: "model-missing",
      status: "active",
    }),
    { status: "not_found" },
  );
});

test("an admin lists a user's grants, and an unknown user is not_found", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(await listUserGrantsForCaller(adminGate, store, { userId: "trainer" }), {
    status: "ok",
    user: trainer,
    grants: [
      {
        modelId: "model-1",
        openrouterId: "openai/gpt-6-astra",
        displayName: "GPT-6 Astra",
        status: "active",
      },
    ],
  });
  assert.deepEqual(await listUserGrantsForCaller(adminGate, store, { userId: "missing" }), {
    status: "not_found",
  });
});

test("an admin grants and revokes per user, idempotently, with unknown ids rejected", async () => {
  const state = seedState();
  const store = memoryStore(state);

  assert.deepEqual(
    await grantChatModelForCaller(adminGate, store, { userId: "trainer", modelId: "model-2" }),
    { status: "ok" },
  );
  assert.deepEqual(await listUserGrantsForCaller(adminGate, store, { userId: "trainer" }), {
    status: "ok",
    user: trainer,
    grants: [
      {
        modelId: "model-1",
        openrouterId: "openai/gpt-6-astra",
        displayName: "GPT-6 Astra",
        status: "active",
      },
      {
        modelId: "model-2",
        openrouterId: "anthropic/claude-6",
        displayName: "Claude 6",
        status: "disabled",
      },
    ],
  });

  assert.deepEqual(
    await grantChatModelForCaller(adminGate, store, { userId: "trainer", modelId: "model-2" }),
    { status: "ok" },
  );

  assert.deepEqual(
    await revokeChatModelForCaller(adminGate, store, { userId: "trainer", modelId: "model-1" }),
    { status: "ok" },
  );
  assert.deepEqual(
    await revokeChatModelForCaller(adminGate, store, { userId: "trainer", modelId: "model-1" }),
    { status: "ok" },
  );
  assert.deepEqual(await listUserGrantsForCaller(adminGate, store, { userId: "trainer" }), {
    status: "ok",
    user: trainer,
    grants: [
      {
        modelId: "model-2",
        openrouterId: "anthropic/claude-6",
        displayName: "Claude 6",
        status: "disabled",
      },
    ],
  });

  assert.deepEqual(
    await grantChatModelForCaller(adminGate, store, { userId: "missing", modelId: "model-1" }),
    { status: "not_found" },
  );
  assert.deepEqual(
    await grantChatModelForCaller(adminGate, store, {
      userId: "trainer",
      modelId: "model-missing",
    }),
    { status: "not_found" },
  );
  assert.deepEqual(
    await revokeChatModelForCaller(adminGate, store, { userId: "missing", modelId: "model-1" }),
    { status: "not_found" },
  );
});
