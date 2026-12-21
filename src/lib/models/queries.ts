import { and, eq } from "drizzle-orm";
import type { ChatModelRows } from "#vgclaw/lib/chats/model.ts";
import db from "#vgclaw/lib/db/client.ts";
import { chatModel, chatModelGrant, chatModelSelection } from "#vgclaw/lib/db/schema.ts";

/**
 * The caller's model rows, read fresh from Postgres on every chat request —
 * the same single-joined-read shape as getAccountAccess. The catalog join is
 * a LEFT JOIN so even a broken reference surfaces as a missing row for the
 * resolver to reject, never as a silent revert to the default model.
 */
export async function getChatModelRows(userId: string): Promise<ChatModelRows> {
  const [row] = await db
    .select({
      modelId: chatModelSelection.modelId,
      openrouterId: chatModel.openrouterId,
      status: chatModel.status,
      grantUserId: chatModelGrant.userId,
    })
    .from(chatModelSelection)
    .leftJoin(chatModel, eq(chatModelSelection.modelId, chatModel.id))
    .leftJoin(
      chatModelGrant,
      and(eq(chatModelGrant.modelId, chatModel.id), eq(chatModelGrant.userId, userId)),
    )
    .where(eq(chatModelSelection.userId, userId));

  if (row === undefined) {
    return { selection: null, model: null, hasGrant: false };
  }

  return {
    selection: { modelId: row.modelId },
    model:
      row.openrouterId === null || row.status === null
        ? null
        : { openrouterId: row.openrouterId, status: row.status },
    hasGrant: row.grantUserId !== null,
  };
}
