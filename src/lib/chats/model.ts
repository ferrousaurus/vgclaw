import type { openRouterText } from "@tanstack/ai-openrouter";
import type { ChatModelStatus } from "#vgclaw/lib/db/schema.ts";

type ChatModel = Parameters<typeof openRouterText>[0];

/**
 * The adapter's model parameter is a literal union of known OpenRouter ids.
 * Catalog rows and the env default choose one at runtime, so the resolver
 * casts here — marking the same trust boundary the former header allowlist
 * gave ENV.OPENROUTER_DEFAULT_MODEL: the database catalog, not this module,
 * decides which identifiers are offered.
 */
function asChatModel(openrouterId: string): ChatModel {
  return openrouterId as ChatModel;
}

/** The rows the chat route resolves a caller's model from, read fresh from Postgres. */
export type ChatModelRows = {
  selection: { modelId: string } | null;
  model: { openrouterId: string; status: ChatModelStatus } | null;
  hasGrant: boolean;
};

export type ChatModelResolution =
  | { status: "ok"; model: ChatModel }
  | { status: "model_removed" | "model_disabled" | "grant_revoked" };

/**
 * Resolve the caller's chat model from their catalog rows, exactly once per
 * outcome. No selection keeps today's behavior: the deployment default.
 * A selection whose catalog row is missing counts as removed, so a broken
 * reference never silently reverts to the default model.
 */
export function resolveChatModel(rows: ChatModelRows, defaultModel: string): ChatModelResolution {
  if (rows.selection === null) {
    return { status: "ok", model: asChatModel(defaultModel) };
  }
  if (rows.model === null || rows.model.status === "removed") {
    return { status: "model_removed" };
  }
  if (rows.model.status === "disabled") {
    return { status: "model_disabled" };
  }
  if (!rows.hasGrant) {
    return { status: "grant_revoked" };
  }
  return { status: "ok", model: asChatModel(rows.model.openrouterId) };
}
