import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approvedAdmin,
  getUserChatCapsForCaller,
  setUserChatCapsForCaller,
  type AdminChatCapsStore,
  type AdminGate,
  type ChatCapsUser,
} from "#vgclaw/lib/admin/chat-caps.ts";

type CallerAccess = { id: string; approved: boolean; isAdmin: boolean };

const gateFor =
  (access: CallerAccess | null): AdminGate =>
  () =>
    Promise.resolve(approvedAdmin(access));

function forbiddenStore(calls: string[]): AdminChatCapsStore {
  const touch = (name: string): never => {
    calls.push(name);
    throw new Error(`store.${name} must not run for a forbidden caller`);
  };
  return {
    // eslint-disable-next-line eslint/require-await -- AdminChatCapsStore contract; touch must throw as a rejection
    async findUsersByDiscordUsername() {
      return touch("findUsersByDiscordUsername");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatCapsStore contract; touch must throw as a rejection
    async findUserById() {
      return touch("findUserById");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatCapsStore contract; touch must throw as a rejection
    async readCaps() {
      return touch("readCaps");
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatCapsStore contract; touch must throw as a rejection
    async writeCaps() {
      return touch("writeCaps");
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
  test(`${label} receives forbidden from getUserChatCaps`, async () => {
    const calls: string[] = [];
    const result = await getUserChatCapsForCaller(gateFor(access), forbiddenStore(calls), {
      discordUsername: "trainer_red",
    });
    assert.deepEqual(result, { status: "forbidden" });
    assert.deepEqual(calls, []);
  });

  test(`${label} receives forbidden from setUserChatCaps`, async () => {
    const calls: string[] = [];
    const result = await setUserChatCapsForCaller(gateFor(access), forbiddenStore(calls), {
      userId: "user",
      ratePerMinute: 10,
      dailySpendCapCents: 500,
      maxConcurrentStreams: 2,
    });
    assert.deepEqual(result, { status: "forbidden" });
    assert.deepEqual(calls, []);
  });
}

test("approvedAdmin accepts only approved admins", () => {
  assert.equal(approvedAdmin(null), null);
  assert.equal(approvedAdmin({ id: "a", approved: false, isAdmin: true }), null);
  assert.equal(approvedAdmin({ id: "b", approved: true, isAdmin: false }), null);
  const admin = { id: "c", approved: true, isAdmin: true };
  assert.deepEqual(approvedAdmin(admin), admin);
});

function memoryStore(
  users: ChatCapsUser[],
  overrides: Map<
    string,
    { ratePerMinute: number; dailySpendCapCents: number; maxConcurrentStreams: number }
  >,
): AdminChatCapsStore {
  return {
    findUsersByDiscordUsername(username) {
      return Promise.resolve(
        users.filter((user) => user.discordUsername?.toLowerCase() === username),
      );
    },
    findUserById(userId) {
      return Promise.resolve(users.find((user) => user.id === userId) ?? null);
    },
    readCaps(userId) {
      return Promise.resolve(overrides.get(userId) ?? null);
    },
    // eslint-disable-next-line eslint/require-await -- AdminChatCapsStore.writeCaps must return a Promise<void>
    async writeCaps(userId, caps) {
      overrides.set(userId, caps);
    },
  };
}

const admin = { id: "admin", approved: true, isAdmin: true };
const trainer: ChatCapsUser = {
  id: "trainer",
  name: "Trainer Red",
  discordUsername: "Trainer_Red",
};

test("an admin views defaults and a saved override for a Discord user", async () => {
  const overrides = new Map();
  const store = memoryStore([trainer], overrides);

  assert.deepEqual(await getUserChatCapsForCaller(gateFor(admin), store, { discordUsername: "" }), {
    status: "not_found",
  });
  assert.deepEqual(
    await getUserChatCapsForCaller(gateFor(admin), store, {
      discordUsername: "trainer_red",
    }),
    {
      status: "ok",
      user: trainer,
      caps: { ratePerMinute: 10, dailySpendCapCents: 500, maxConcurrentStreams: 2 },
      isDefault: true,
    },
  );

  assert.deepEqual(
    await setUserChatCapsForCaller(gateFor(admin), store, {
      userId: "trainer",
      ratePerMinute: 4,
      dailySpendCapCents: 1250,
      maxConcurrentStreams: 1,
    }),
    { status: "ok" },
  );
  assert.deepEqual(
    await getUserChatCapsForCaller(gateFor(admin), store, {
      discordUsername: "trainer_red",
    }),
    {
      status: "ok",
      user: trainer,
      caps: { ratePerMinute: 4, dailySpendCapCents: 1250, maxConcurrentStreams: 1 },
      isDefault: false,
    },
  );
});

test("an admin gets ambiguous for duplicate Discord handles and not_found for unknown user ids", async () => {
  const duplicateStore = memoryStore(
    [trainer, { id: "trainer-2", name: "Other Trainer", discordUsername: "trainer_red" }],
    new Map(),
  );
  assert.deepEqual(
    await getUserChatCapsForCaller(gateFor(admin), duplicateStore, {
      discordUsername: "trainer_red",
    }),
    { status: "ambiguous" },
  );

  assert.deepEqual(
    await setUserChatCapsForCaller(gateFor(admin), memoryStore([], new Map()), {
      userId: "missing",
      ratePerMinute: 10,
      dailySpendCapCents: 500,
      maxConcurrentStreams: 2,
    }),
    { status: "not_found" },
  );
});
