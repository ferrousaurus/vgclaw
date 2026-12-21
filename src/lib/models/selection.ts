import type { AccountAccess } from "#vgclaw/lib/account-access.ts";

/** A model the caller may pick: one of their granted, active rows. */
export type MyChatModel = {
  id: string;
  openrouterId: string;
  displayName: string;
};

/** Storage the model-selection handlers use; production binds Postgres. */
export type MyChatModelsStore = {
  listGrantedActive: (userId: string) => Promise<MyChatModel[]>;
  readSelection: (userId: string) => Promise<{ modelId: string } | null>;
  writeSelection: (userId: string, modelId: string) => Promise<void>;
  clearSelection: (userId: string) => Promise<void>;
};

/** Reads the caller's fresh account access; unauthenticated callers yield null. */
export type AccountGate = () => Promise<AccountAccess | null>;

export type GetMyChatModelsResult =
  | { status: "unauthenticated" }
  | { status: "pending" }
  | { status: "ok"; models: MyChatModel[]; selection: string | null };

/** The caller's granted, active models plus their current selection, if any. */
export async function getMyChatModelsForCaller(
  getAccess: AccountGate,
  store: MyChatModelsStore,
): Promise<GetMyChatModelsResult> {
  const access = await getAccess();
  if (access === null) {
    return { status: "unauthenticated" };
  }
  if (!access.approved) {
    return { status: "pending" };
  }

  const [models, selection] = await Promise.all([
    store.listGrantedActive(access.id),
    store.readSelection(access.id),
  ]);
  return { status: "ok", models, selection: selection?.modelId ?? null };
}

export type SetMyChatModelInput = { kind: "model"; modelId: string } | { kind: "default" };

export type SetMyChatModelResult =
  | { status: "unauthenticated" }
  | { status: "pending" }
  | { status: "not_found" }
  | { status: "ok" };

/**
 * Set the caller's selection, or clear it by choosing the default. The model
 * path accepts only a granted, active catalog row — anything else, including
 * a row that was granted and then disabled, returns not_found. Choosing the
 * default is the explicit user action that returns the caller to
 * ENV.OPENROUTER_DEFAULT_MODEL.
 */
export async function setMyChatModelForCaller(
  getAccess: AccountGate,
  store: MyChatModelsStore,
  data: SetMyChatModelInput,
): Promise<SetMyChatModelResult> {
  const access = await getAccess();
  if (access === null) {
    return { status: "unauthenticated" };
  }
  if (!access.approved) {
    return { status: "pending" };
  }

  if (data.kind === "default") {
    await store.clearSelection(access.id);
    return { status: "ok" };
  }

  const grantedActive = await store.listGrantedActive(access.id);
  if (!grantedActive.some((model) => model.id === data.modelId)) {
    return { status: "not_found" };
  }

  await store.writeSelection(access.id, data.modelId);
  return { status: "ok" };
}
