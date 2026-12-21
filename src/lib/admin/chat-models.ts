import type { AdminGate } from "#vgclaw/lib/admin/chat-caps.ts";
import type { ChatModelStatus } from "#vgclaw/lib/db/schema.ts";

/** A catalog row as the admin surface sees it. */
export type AdminChatModel = {
  id: string;
  openrouterId: string;
  displayName: string;
  status: ChatModelStatus;
};

/** A user as the grants surface sees it. */
export type GrantUser = {
  id: string;
  name: string;
  discordUsername: string | null;
  approved: boolean;
};

/** A user's grant joined with its catalog row. */
export type UserGrant = {
  modelId: string;
  openrouterId: string;
  displayName: string;
  status: ChatModelStatus;
};

/** Storage operations the model handlers use; production binds Postgres. */
export type AdminChatModelsStore = {
  listModels: () => Promise<AdminChatModel[]>;
  findModelByOpenRouterId: (openrouterId: string) => Promise<AdminChatModel | null>;
  findModelById: (modelId: string) => Promise<AdminChatModel | null>;
  insertModel: (openrouterId: string, displayName: string) => Promise<AdminChatModel>;
  updateModelStatus: (modelId: string, status: ChatModelStatus) => Promise<void>;
  listGrantUsers: () => Promise<GrantUser[]>;
  findGrantUserById: (userId: string) => Promise<GrantUser | null>;
  listUserGrants: (userId: string) => Promise<UserGrant[]>;
  insertGrant: (userId: string, modelId: string) => Promise<void>;
  deleteGrant: (userId: string, modelId: string) => Promise<void>;
};

export type ListChatModelsResult =
  | { status: "forbidden" }
  | { status: "ok"; models: AdminChatModel[] };

/** Every catalog row with its status, for the admin list. */
export async function listChatModelsForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
): Promise<ListChatModelsResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  return { status: "ok", models: await store.listModels() };
}

export type AddChatModelResult =
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "duplicate" }
  | { status: "ok"; model: AdminChatModel };

/** Add a model to the catalog as active. Identifiers are admin free text. */
export async function addChatModelForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
  data: { openrouterId: string; displayName: string },
): Promise<AddChatModelResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  const openrouterId = data.openrouterId.trim();
  const displayName = data.displayName.trim();
  if (openrouterId.length === 0 || displayName.length === 0) {
    return { status: "not_found" };
  }

  if ((await store.findModelByOpenRouterId(openrouterId)) !== null) {
    return { status: "duplicate" };
  }

  return { status: "ok", model: await store.insertModel(openrouterId, displayName) };
}

export type SetChatModelStatusResult =
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "ok" };

/** Set a catalog row's status. Every transition is allowed; nothing is deleted. */
export async function setChatModelStatusForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
  data: { modelId: string; status: ChatModelStatus },
): Promise<SetChatModelStatusResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  if ((await store.findModelById(data.modelId)) === null) {
    return { status: "not_found" };
  }

  await store.updateModelStatus(data.modelId, data.status);
  return { status: "ok" };
}

export type ListGrantUsersResult = { status: "forbidden" } | { status: "ok"; users: GrantUser[] };

/** Every account, for picking whose grants to manage. */
export async function listGrantUsersForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
): Promise<ListGrantUsersResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  return { status: "ok", users: await store.listGrantUsers() };
}

export type ListUserGrantsResult =
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "ok"; user: GrantUser; grants: UserGrant[] };

/** One user's grants, joined with their catalog rows. */
export async function listUserGrantsForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
  data: { userId: string },
): Promise<ListUserGrantsResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  const user = await store.findGrantUserById(data.userId);
  if (user === null) {
    return { status: "not_found" };
  }

  return { status: "ok", user, grants: await store.listUserGrants(data.userId) };
}

export type GrantChatModelResult =
  | { status: "forbidden" }
  | { status: "not_found" }
  | { status: "ok" };

/** Grant a model to a user. Re-granting an existing grant is a no-op. */
export async function grantChatModelForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
  data: { userId: string; modelId: string },
): Promise<GrantChatModelResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  if ((await store.findGrantUserById(data.userId)) === null) {
    return { status: "not_found" };
  }
  if ((await store.findModelById(data.modelId)) === null) {
    return { status: "not_found" };
  }

  await store.insertGrant(data.userId, data.modelId);
  return { status: "ok" };
}

/** Revoke a user's grant. Revoking an absent grant is a no-op. */
export async function revokeChatModelForCaller(
  requireAdmin: AdminGate,
  store: AdminChatModelsStore,
  data: { userId: string; modelId: string },
): Promise<GrantChatModelResult> {
  if ((await requireAdmin()) === null) {
    return { status: "forbidden" };
  }

  if ((await store.findGrantUserById(data.userId)) === null) {
    return { status: "not_found" };
  }
  if ((await store.findModelById(data.modelId)) === null) {
    return { status: "not_found" };
  }

  await store.deleteGrant(data.userId, data.modelId);
  return { status: "ok" };
}
