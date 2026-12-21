import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import db from "#vgclaw/lib/db/client.ts";
import { chatModel, chatModelGrant, chatModelSelection } from "#vgclaw/lib/db/schema.ts";
import {
  getMyChatModelsForCaller,
  setMyChatModelForCaller,
  type MyChatModelsStore,
} from "#vgclaw/lib/models/selection.ts";

const myChatModelsStore: MyChatModelsStore = {
  async listGrantedActive(userId) {
    const models = await db
      .select({
        id: chatModel.id,
        openrouterId: chatModel.openrouterId,
        displayName: chatModel.displayName,
      })
      .from(chatModelGrant)
      .innerJoin(chatModel, eq(chatModelGrant.modelId, chatModel.id))
      .where(and(eq(chatModelGrant.userId, userId), eq(chatModel.status, "active")));
    return models;
  },
  async readSelection(userId) {
    const [row] = await db
      .select({ modelId: chatModelSelection.modelId })
      .from(chatModelSelection)
      .where(eq(chatModelSelection.userId, userId));
    return row ?? null;
  },
  async writeSelection(userId, modelId) {
    await db
      .insert(chatModelSelection)
      .values({ userId, modelId })
      .onConflictDoUpdate({
        target: chatModelSelection.userId,
        set: { modelId, updatedAt: new Date() },
      });
  },
  async clearSelection(userId) {
    await db.delete(chatModelSelection).where(eq(chatModelSelection.userId, userId));
  },
};

export const getMyChatModels = createServerFn({ method: "GET" }).handler(() =>
  getMyChatModelsForCaller(() => getAccountAccess(getRequestHeaders()), myChatModelsStore),
);

export const setMyChatModel = createServerFn({ method: "POST" })
  .validator(
    z.union([
      z.strictObject({ kind: z.literal("model"), modelId: z.uuid() }),
      z.strictObject({ kind: z.literal("default") }),
    ]),
  )
  .handler(({ data }) =>
    setMyChatModelForCaller(() => getAccountAccess(getRequestHeaders()), myChatModelsStore, data),
  );
