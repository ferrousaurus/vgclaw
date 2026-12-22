import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { getAccountAccess } from "#vgclaw/lib/account-access.ts";
import {
  createTeamChatForUser,
  deleteOwnedTeamChat,
  getOwnedTeamChat,
  isUuid,
  listTeamChatsForUser,
} from "#vgclaw/lib/chats/storage.ts";

/**
 * Resolves the current user from the server-side session AND a fresh user
 * table read. Unapproved accounts get the same "unauthenticated" response as
 * signed-out users, matching the team server functions.
 */
async function currentApprovedUserId(): Promise<string | null> {
  const access = await getAccountAccess(getRequestHeaders());

  if (access === null || !access.approved) {
    return null;
  }

  return access.id;
}

const teamIdValidator = z.object({ teamId: z.string() });
const teamChatIdValidator = z.object({ teamId: z.string(), chatId: z.string() });

export const listTeamChats = createServerFn({ method: "GET" })
  .validator(teamIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (!isUuid(data.teamId)) {
      return { status: "forbidden" } as const;
    }

    const chats = await listTeamChatsForUser(userId, data.teamId);

    if (chats === null) {
      return { status: "forbidden" } as const;
    }

    return { status: "ok", chats } as const;
  });

export const createTeamChat = createServerFn({ method: "POST" })
  .validator(teamIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (!isUuid(data.teamId)) {
      return { status: "forbidden" } as const;
    }

    const created = await createTeamChatForUser(userId, data.teamId);

    if (created === null) {
      return { status: "forbidden" } as const;
    }

    return {
      status: "ok",
      chat: {
        id: created.id,
        title: created.title,
        updatedAt: created.updatedAt,
        messagesJson: JSON.stringify(created.messages),
      },
    } as const;
  });

export const deleteTeamChat = createServerFn({ method: "POST" })
  .validator(teamChatIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (!isUuid(data.teamId) || !isUuid(data.chatId)) {
      return { status: "forbidden" } as const;
    }

    const deleted = await deleteOwnedTeamChat(userId, data.teamId, data.chatId);

    // A chat the user cannot access is indistinguishable from a missing one.
    if (!deleted) {
      return { status: "forbidden" } as const;
    }

    return { status: "ok" } as const;
  });

export const getTeamChat = createServerFn({ method: "GET" })
  .validator(teamChatIdValidator)
  .handler(async ({ data }) => {
    const userId = await currentApprovedUserId();

    if (userId === null) {
      return { status: "unauthenticated" } as const;
    }

    if (!isUuid(data.teamId) || !isUuid(data.chatId)) {
      return { status: "forbidden" } as const;
    }

    const found = await getOwnedTeamChat(userId, data.teamId, data.chatId);

    // A chat the user cannot access is indistinguishable from a missing one.
    if (found === null) {
      return { status: "forbidden" } as const;
    }

    return {
      status: "ok",
      chat: {
        id: found.id,
        title: found.title,
        updatedAt: found.updatedAt,
        messagesJson: JSON.stringify(found.messages),
      },
    } as const;
  });
